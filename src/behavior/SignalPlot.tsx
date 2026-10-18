import { useEffect, useMemo, useRef, useState } from "react";
import type { BehaviorRun } from "./types";

const HEIGHT = 210;
const MARGIN = { top: 12, right: 14, bottom: 26, left: 52 };
const COLORS = [
  "#246bce",
  "#c2571f",
  "#23805c",
  "#8a4fb8",
  "#b3283f",
  "#0f7c8c",
  "#8a7000",
  "#5a6b7d",
];

/** Bounded tick generation: the loop is integer-counted and carries an
 * explicit floating-point progress guard, so a huge offset with a tiny
 * range (where `value + spacing === value`) degrades to endpoint labels
 * instead of never terminating. */
function ticks(min: number, max: number, count: number): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max) || min === max)
    return [min];
  const rough = (max - min) / count;
  if (!Number.isFinite(rough) || rough <= 0) return [min, max];
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const error = rough / magnitude;
  const spacing =
    magnitude * (error >= 7.5 ? 10 : error >= 3 ? 5 : error >= 1.5 ? 2 : 1);
  if (!Number.isFinite(spacing) || spacing <= 0) return [min, max];
  const values: number[] = [];
  let value = Math.ceil(min / spacing) * spacing;
  if (!Number.isFinite(value)) return [min, max];
  for (let taken = 0; taken <= count + 1; taken++) {
    if (value > max + spacing * 1e-6) break;
    values.push(value);
    const next = value + spacing;
    if (next === value || !Number.isFinite(next)) break;
    value = next;
  }
  return values.length >= 2 ? values : [min, max];
}

const tickLabel = (value: number) => String(Number(value.toPrecision(6)));

/** Labels for one axis; when rounding collapses distinct ticks onto the
 * same text (huge offset, tiny span), fall back to full-precision text. */
function axisLabels(values: number[]): string[] {
  const rounded = values.map(tickLabel);
  return new Set(rounded).size === rounded.length
    ? rounded
    : values.map(String);
}

/**
 * SVG scope over one run's sampled signals: real axes with tick labels, a
 * legend carrying each signal's declared unit, bounded extrema-preserving
 * path rendering for long traces, and exact-sample inspection (pointer or
 * arrow keys) that reports the recorded values, never interpolated ones.
 * The chart is sized to its measured container, so labels stay readable at
 * narrow widths instead of being scaled down by a fixed viewBox, and the
 * value mapping is computed in magnitude-scaled units so opposite-sign
 * extremes cannot overflow the span arithmetic into a flat lie.
 */
export function SignalPlot({
  times,
  signals,
}: {
  times: number[];
  signals: BehaviorRun["signals"];
}) {
  const frameRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(320);
  const [sample, setSample] = useState<number | null>(null);

  useEffect(() => {
    const element = frameRef.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      const measured = entries[0]?.contentRect.width;
      if (measured) setWidth(Math.max(240, Math.floor(measured)));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const plotWidth = Math.max(60, width - MARGIN.left - MARGIN.right);
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
  const count = times.length;

  // The inspected index is clamped to the displayed dataset, so switching
  // to a shorter run can never read past its end.
  const inspected =
    sample === null ? null : Math.min(sample, Math.max(0, count - 1));

  const { t0, t1, scale, sLo, sHi } = useMemo(() => {
    let lo = Infinity;
    let hi = -Infinity;
    for (const signal of signals)
      for (const value of signal.values) {
        if (!Number.isFinite(value)) continue;
        if (value < lo) lo = value;
        if (value > hi) hi = value;
      }
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
      lo = 0;
      hi = 1;
    }
    if (lo === hi) {
      lo -= 1;
      hi += 1;
    }
    // Scale by the largest magnitude first: (hi - lo) itself can overflow
    // for finite opposite-sign extremes, while hi/scale - lo/scale cannot.
    const magnitude = Math.max(Math.abs(lo), Math.abs(hi)) || 1;
    let low = lo / magnitude;
    let high = hi / magnitude;
    if (high === low) {
      low -= 1;
      high += 1;
    }
    const pad = (high - low) * 0.08;
    return {
      t0: times[0] ?? 0,
      t1: times.at(-1) ?? 1,
      scale: magnitude,
      sLo: low - pad,
      sHi: high + pad,
    };
  }, [times, signals]);

  const xOf = (t: number) =>
    MARGIN.left + ((t - t0) / (t1 - t0 || 1)) * plotWidth;
  const yOf = (v: number) =>
    MARGIN.top + (1 - (v / scale - sLo) / (sHi - sLo || 1)) * plotHeight;

  const bucketSize = Math.max(1, Math.ceil(count / Math.max(150, plotWidth)));
  const reduced = count > bucketSize;

  const paths = useMemo(() => {
    return signals.map((signal) => {
      let d = "";
      let penDown = false;
      const emit = (value: number, index: number) => {
        d += `${penDown ? "L" : "M"}${xOf(times[index] ?? 0).toFixed(1)} ${yOf(value).toFixed(1)}`;
        penDown = true;
      };
      for (let start = 0; start < count; start += bucketSize) {
        const end = Math.min(count, start + bucketSize);
        let min = Infinity;
        let max = -Infinity;
        let minAt = -1;
        let maxAt = -1;
        for (let index = start; index < end; index++) {
          const value = signal.values[index];
          if (!Number.isFinite(value)) continue;
          if (value < min) {
            min = value;
            minAt = index;
          }
          if (value > max) {
            max = value;
            maxAt = index;
          }
        }
        if (minAt < 0) {
          // No finite sample in this bucket: break the trace honestly.
          penDown = false;
          continue;
        }
        // Emit the bucket's extremes in their recorded order, so a fast
        // oscillation keeps its amplitude instead of aliasing flat.
        if (minAt <= maxAt) {
          emit(min, minAt);
          emit(max, maxAt);
        } else {
          emit(max, maxAt);
          emit(min, minAt);
        }
      }
      return d;
    });
    // Layout-only closures; recompute whenever frame or data changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signals, times, count, bucketSize, plotWidth, t0, t1, scale, sLo, sHi]);

  const xTicks = useMemo(() => ticks(t0, t1, 4), [t0, t1]);
  const yTicksRaw = useMemo(() => ticks(sLo, sHi, 4), [sLo, sHi]);
  const yTicks = yTicksRaw.map((tick) => tick * scale);
  const xLabels = axisLabels(xTicks);
  const yLabels = axisLabels(yTicks);

  const nearestSample = (clientX: number) => {
    const frame = frameRef.current;
    if (!frame || count < 2) return count ? 0 : null;
    const rect = frame.getBoundingClientRect();
    const ratio = (clientX - rect.left - MARGIN.left) / plotWidth;
    const t = t0 + Math.min(1, Math.max(0, ratio)) * (t1 - t0);
    const step = (t1 - t0) / (count - 1);
    const index = Math.round((t - t0) / (step || 1));
    return Math.min(count - 1, Math.max(0, index));
  };

  const moveSample = (delta: number) => {
    if (!count) return;
    setSample((current) => {
      const base = current ?? Math.floor(count / 2);
      return Math.min(count - 1, Math.max(0, base + delta));
    });
  };

  if (!count || signals.length === 0)
    return (
      <p className="behavior-hint">
        No signals were recorded for this run. Add a Scope block or set the
        watch flag on a block, then run again.
      </p>
    );

  const markerX = inspected !== null ? xOf(times[inspected] ?? 0) : null;

  return (
    <div className="behavior-plot" ref={frameRef}>
      <svg
        width={width}
        height={HEIGHT}
        role="img"
        aria-label={`Signal plot of ${signals
          .map((signal) => signal.name)
          .join(
            ", ",
          )} over ${t0} to ${t1} seconds. Focus and use left and right arrow keys to inspect exact samples.`}
        tabIndex={0}
        onKeyDown={(event) => {
          if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
            event.preventDefault();
            moveSample(event.key === "ArrowLeft" ? -1 : 1);
          }
          if (event.key === "Home") {
            event.preventDefault();
            setSample(0);
          }
          if (event.key === "End") {
            event.preventDefault();
            setSample(count - 1);
          }
        }}
      >
        {yTicks.map((tick, index) => (
          <g key={`y${index}`}>
            <line
              x1={MARGIN.left}
              x2={MARGIN.left + plotWidth}
              y1={yOf(tick)}
              y2={yOf(tick)}
              stroke="#eef2f6"
            />
            <text
              x={MARGIN.left - 6}
              y={yOf(tick) + 3}
              textAnchor="end"
              fontSize={10}
              fill="#8499ab"
            >
              {yLabels[index]}
            </text>
          </g>
        ))}
        {xTicks.map((tick, index) => (
          <text
            key={`x${index}`}
            x={xOf(tick)}
            y={HEIGHT - 10}
            textAnchor="middle"
            fontSize={10}
            fill="#8499ab"
          >
            {xLabels[index]}
          </text>
        ))}
        <line
          x1={MARGIN.left}
          x2={MARGIN.left + plotWidth}
          y1={MARGIN.top + plotHeight}
          y2={MARGIN.top + plotHeight}
          stroke="#c9d5e0"
        />
        <line
          x1={MARGIN.left}
          x2={MARGIN.left}
          y1={MARGIN.top}
          y2={MARGIN.top + plotHeight}
          stroke="#c9d5e0"
        />
        <text
          x={MARGIN.left + plotWidth / 2}
          y={HEIGHT}
          textAnchor="middle"
          fontSize={9}
          fill="#8499ab"
        >
          Time (s)
        </text>
        {markerX !== null && (
          <line
            x1={markerX}
            x2={markerX}
            y1={MARGIN.top}
            y2={MARGIN.top + plotHeight}
            stroke="#b3283f"
            strokeDasharray="3 2"
          />
        )}
        {paths.map((d, index) => (
          <path
            key={signals[index].blockId}
            d={d}
            fill="none"
            stroke={COLORS[index % COLORS.length]}
            strokeWidth={1.5}
          />
        ))}
        {markerX !== null &&
          signals.map((signal, index) => {
            const value = signal.values[inspected ?? 0];
            if (!Number.isFinite(value)) return null;
            return (
              <circle
                key={`m${signal.blockId}`}
                cx={markerX}
                cy={yOf(value)}
                r={3}
                fill={COLORS[index % COLORS.length]}
              />
            );
          })}
        <rect
          x={MARGIN.left}
          y={MARGIN.top}
          width={plotWidth}
          height={plotHeight}
          fill="transparent"
          onPointerDown={(event) => setSample(nearestSample(event.clientX))}
          onPointerMove={(event) => {
            if (event.pointerType === "touch") {
              if (event.buttons > 0) setSample(nearestSample(event.clientX));
            } else if (event.buttons === 0)
              setSample(nearestSample(event.clientX));
          }}
          onPointerLeave={() => setSample(null)}
        />
      </svg>
      <ul className="behavior-legend">
        {signals.map((signal, index) => (
          <li key={signal.blockId}>
            <span
              className="behavior-legend-swatch"
              style={{ background: COLORS[index % COLORS.length] }}
            />
            {signal.name}
            {signal.unit ? ` (${signal.unit})` : ""}
          </li>
        ))}
      </ul>
      <p className="behavior-plot-readout">
        {inspected === null
          ? "Tap or move over the plot to inspect exact samples — arrow keys work too."
          : `t = ${String(times[inspected])} s` +
            signals
              .map(
                (signal) =>
                  `  ·  ${signal.name}: ${String(signal.values[inspected])}${
                    signal.unit ? ` ${signal.unit}` : ""
                  }`,
              )
              .join("")}
      </p>
      {reduced && (
        <p className="behavior-hint" style={{ padding: "0 6px" }}>
          Long traces are drawn as per-pixel minimum/maximum of the recorded
          samples; sample inspection and exports carry the exact values.
        </p>
      )}
    </div>
  );
}

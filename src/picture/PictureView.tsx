// The Picture view (R182): the design drawn as its real parts and their
// wires, in the diagram's place, read-only. It answers the same controls as
// the diagram (the zoom buttons, Fit, the presentation's steps), so nothing
// else in the editor needs to know which of the two is showing. Loaded only
// when it is first turned on.

import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import type { Ref } from "react";
import type { Design } from "../design/types";
import type { Lang } from "../i18n/lang";
import { PICTURE } from "../i18n/picture";
import type { DiagramControls, ZoomSource } from "../ui/Diagram";
import { paletteFor } from "../ui/palette";
import { useTheme } from "../ui/ThemeProvider";
import { pictureModel, type Rect } from "./model";
import { pictureNote } from "./note";
import { PictureLayers, PX_PER_MM } from "./PictureSvg";
import "./picture.css";

type Props = {
  design: Design;
  lang: Lang;
  controls?: Ref<DiagramControls>;
  onZoomChange?(zoom: number, source: ZoomSource): void;
};

/** The view: `s` screen pixels per millimetre, the picture's (0, 0) at (`x`, `y`) on screen. */
type View = { s: number; x: number; y: number };

const MIN_S = PX_PER_MM * 0.1;
const MAX_S = PX_PER_MM * 8;
const STEP = 1.25;
const clampS = (s: number) => Math.min(MAX_S, Math.max(MIN_S, s));

export default function PictureView({ design, lang, controls, onZoomChange }: Props) {
  const { theme } = useTheme();
  const palette = paletteFor(theme);
  const picture = useMemo(() => pictureModel(design, lang), [design, lang]);
  const note = useMemo(() => pictureNote(picture, lang), [picture, lang]);
  const t = PICTURE[lang];

  const root = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>({ s: PX_PER_MM, x: 0, y: 0 });
  const viewRef = useRef(view);
  const zoomCb = useRef(onZoomChange);
  zoomCb.current = onZoomChange;

  const show = useCallback((next: View, source: ZoomSource) => {
    const zoomed = next.s !== viewRef.current.s;
    viewRef.current = next;
    setView(next);
    if (zoomed || source === "load") zoomCb.current?.(next.s / PX_PER_MM, source);
  }, []);

  const size = () => {
    const el = root.current;
    return { w: el?.clientWidth || 800, h: el?.clientHeight || 600 };
  };

  /** Fits a rectangle of the picture (mm) to the view with a margin. */
  const fitRect = useCallback(
    (r: Rect, source: ZoomSource, most = MAX_S) => {
      const { w, h } = size();
      const pad = 24;
      const s = clampS(Math.min(most, (w - 2 * pad) / Math.max(r.w, 1), (h - 2 * pad) / Math.max(r.h, 1)));
      show({ s, x: w / 2 - (r.x + r.w / 2) * s, y: h / 2 - (r.y + r.h / 2) * s }, source);
    },
    [show],
  );
  const whole = useCallback((): Rect => ({ x: 0, y: 0, w: picture.width, h: picture.height }), [picture]);

  const zoomAbout = useCallback(
    (factor: number, ax: number, ay: number, source: ZoomSource) => {
      const v = viewRef.current;
      const s = clampS(v.s * factor);
      const k = s / v.s;
      show({ s, x: ax - (ax - v.x) * k, y: ay - (ay - v.y) * k }, source);
    },
    [show],
  );

  const middle = () => {
    const { w, h } = size();
    return [w / 2, h / 2] as const;
  };

  useImperativeHandle(
    controls,
    () => ({
      zoomIn: () => zoomAbout(STEP, ...middle(), "control"),
      zoomOut: () => zoomAbout(1 / STEP, ...middle(), "control"),
      resetZoom: () => zoomAbout(PX_PER_MM / viewRef.current.s, ...middle(), "control"),
      fit: () => fitRect(whole(), "control"),
      panBy: (dx, dy) => {
        const v = viewRef.current;
        show({ ...v, x: v.x + dx, y: v.y + dy }, "control");
      },
      frame: (dx, dy, factor, about) => {
        const box = root.current?.getBoundingClientRect();
        zoomAbout(factor, about.x - (box?.left ?? 0), about.y - (box?.top ?? 0), "control");
        const v = viewRef.current;
        show({ ...v, x: v.x + dx, y: v.y + dy }, "control");
      },
      cancelPending: () => {},
      focusPart: (id) => {
        const part = id ? picture.parts.find((p) => p.id === id) : undefined;
        if (part) fitRect(part.block, "control", PX_PER_MM * 3);
        else fitRect(whole(), "control");
      },
    }),
    [zoomAbout, fitRect, whole, show, picture],
  );

  // Fitted when it opens and whenever the design changes; refitted when the stage changes size.
  useEffect(() => {
    fitRect(whole(), "load");
  }, [fitRect, whole]);
  useEffect(() => {
    const el = root.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    let first = true;
    const ro = new ResizeObserver(() => {
      if (first) return void (first = false);
      fitRect(whole(), "load");
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [fitRect, whole]);

  // The wheel zooms about the pointer (a listener that may cancel the page's scroll).
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const box = el.getBoundingClientRect();
      zoomAbout(Math.exp(-e.deltaY * 0.0015), e.clientX - box.left, e.clientY - box.top, "wheel");
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomAbout]);

  // A drag pans; two fingers pinch.
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const map = pointers.current;
    const last = map.get(e.pointerId);
    if (!last) return;
    const now = { x: e.clientX, y: e.clientY };
    if (map.size >= 2) {
      // Pinch: the distance to the other finger changes the zoom, about the point between them.
      const other = [...map.entries()].find(([id]) => id !== e.pointerId)?.[1];
      if (other) {
        const before = Math.hypot(last.x - other.x, last.y - other.y);
        const after = Math.hypot(now.x - other.x, now.y - other.y);
        const box = root.current!.getBoundingClientRect();
        if (before > 0) zoomAbout(after / before, (other.x + now.x) / 2 - box.left, (other.y + now.y) / 2 - box.top, "wheel");
      }
    } else {
      const v = viewRef.current;
      show({ ...v, x: v.x + now.x - last.x, y: v.y + now.y - last.y }, "control");
    }
    map.set(e.pointerId, now);
  };
  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const v = viewRef.current;
    const step = 40;
    const moves: Record<string, [number, number]> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    if (moves[e.key]) show({ ...v, x: v.x + moves[e.key][0], y: v.y + moves[e.key][1] }, "control");
    else if (e.key === "+" || e.key === "=") zoomAbout(STEP, ...middle(), "control");
    else if (e.key === "-") zoomAbout(1 / STEP, ...middle(), "control");
    else if (e.key === "0") fitRect(whole(), "control");
    else return;
    e.preventDefault();
  };

  const empty = picture.parts.length === 0;
  return (
    <div className="picture-view" data-picture="" data-picture-parts={picture.parts.length} data-picture-real={picture.real} data-picture-strip={picture.onStrip}>
      <div
        ref={root}
        className="picture-stage"
        tabIndex={0}
        role="img"
        aria-label={empty ? t.empty : t.label(picture.parts.length, picture.wires.length)}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onKeyDown={onKeyDown}
      >
        <svg className="picture-svg" xmlns="http://www.w3.org/2000/svg" aria-hidden>
          <g transform={`translate(${view.x} ${view.y}) scale(${view.s})`} fontFamily="inherit">
            <PictureLayers picture={picture} design={design} lang={lang} palette={palette} paper={palette.canvas} />
          </g>
        </svg>
      </div>
      <div className="picture-note" data-picture-note="">
        {note.map((line, i) => (
          <p key={i}>{line}</p>
        ))}
      </div>
    </div>
  );
}

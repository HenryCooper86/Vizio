// The key to the live wires (R166, R195), in the diagram's corner while the
// console runs: each look a wire has now, drawn by the wire's own drawing
// (LiveMarks over the base line), with its name. Only the looks some wire
// shows are listed, so the key never names what isn't there. The swatches
// stand still; the wire's own dashes move only where its way is certain.

import type { LiveWire } from "../sim/liveWires";
import { useUi } from "../i18n/LangProvider";
import type { WireType } from "../tables/pinTable";
import type { Palette } from "./palette";
import { LiveMarks, liveLook, type LiveLook } from "./WireView";

const ROWS: readonly LiveLook[] = ["high", "low", "pwm", "drive", "analog", "float", "bus", "off", "power", "ground"];

/** A sample of each look, as a wire of that look would carry it. */
const SAMPLE: Record<LiveLook, { live: LiveWire; type: WireType }> = {
  high: { live: { state: "high" }, type: "signal" },
  low: { live: { state: "low" }, type: "signal" },
  pwm: { live: { state: "pwm", amount: 0.5 }, type: "signal" },
  drive: { live: { state: "pwm", amount: 0.75, drive: 0.75 }, type: "power" },
  analog: { live: { state: "analog", amount: 0.6 }, type: "signal" },
  float: { live: { state: "float" }, type: "signal" },
  bus: { live: { state: "bus" }, type: "signal" },
  off: { live: { state: "low", idle: true }, type: "power" },
  power: { live: { state: "power" }, type: "power" },
  ground: { live: { state: "ground" }, type: "ground" },
};

const LINE = "M4 7 H32";

function Swatch({ look, palette }: { look: LiveLook; palette: Palette }) {
  const { live, type } = SAMPLE[look];
  const base = palette.wire[type];
  return (
    <svg width={36} height={14} aria-hidden="true" focusable="false" data-live-swatch={look}>
      <LiveMarks d={LINE} live={live} color={base.color} palette={palette} behind />
      {look !== "off" && <path d={LINE} fill="none" stroke={base.color} strokeWidth={2.25} strokeDasharray={base.dash} />}
      <LiveMarks d={LINE} live={live} color={base.color} palette={palette} behind={false} />
    </svg>
  );
}

/** The looks some wire shows now, in the key's order. */
export function legendRows(live: ReadonlyMap<string, LiveWire>): LiveLook[] {
  const shown = new Set([...live.values()].map(liveLook));
  return ROWS.filter((r) => shown.has(r));
}

export function LiveLegend({ live, palette }: { live: ReadonlyMap<string, LiveWire>; palette: Palette }) {
  const m = useUi().diagram.live;
  const rows = legendRows(live);
  if (!rows.length) return null;
  return (
    <div className="live-legend" data-live-legend="">
      <span className="live-legend-title">{m.title}</span>
      <ul aria-label={m.title}>
        {rows.map((r) => (
          <li key={r} data-live-row={r}>
            <Swatch look={r} palette={palette} />
            {m[r]}
          </li>
        ))}
      </ul>
    </div>
  );
}

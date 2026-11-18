// The key to the live wires (R166), in the diagram's corner while the console
// runs: each state drawn as the wire draws it, with its name.

import type { LiveWire } from "../sim/liveWires";
import { useUi } from "../i18n/LangProvider";
import type { Palette } from "./palette";
import { pwmDash } from "./WireView";

const ROWS = ["high", "low", "pwm", "bus", "power", "ground"] as const;

function Swatch({ state, palette }: { state: (typeof ROWS)[number]; palette: Palette }) {
  const L = palette.live;
  const line = { x1: 3, y1: 6, x2: 29, y2: 6, strokeLinecap: "round" as const };
  return (
    <svg width={32} height={12} aria-hidden="true" focusable="false">
      {state === "high" && <line {...line} stroke={L.high} strokeWidth={3} />}
      {state === "low" && <line {...line} stroke={L.low} strokeWidth={2.75} />}
      {state === "pwm" && (
        <>
          <line {...line} stroke={L.low} strokeWidth={2.75} />
          <line {...line} strokeLinecap="butt" stroke={L.high} strokeWidth={3} strokeDasharray={pwmDash(0.5)} />
        </>
      )}
      {state === "bus" && <line {...line} stroke={L.bus} strokeWidth={3.5} strokeDasharray="0.5 5.5" />}
      {state === "power" && (
        <>
          <line {...line} stroke={palette.wire.power.color} strokeOpacity={0.28} strokeWidth={8} />
          <line {...line} stroke={palette.wire.power.color} strokeWidth={2.25} />
        </>
      )}
      {state === "ground" && (
        <>
          <line {...line} stroke={L.ground} strokeOpacity={0.22} strokeWidth={7} />
          <line {...line} strokeLinecap="butt" stroke={palette.wire.ground.color} strokeWidth={2.25} strokeDasharray={palette.wire.ground.dash} />
        </>
      )}
    </svg>
  );
}

/** Only the states some wire shows now, so the key never names what isn't there. */
export function LiveLegend({ live, palette }: { live: ReadonlyMap<string, LiveWire>; palette: Palette }) {
  const m = useUi().diagram.live;
  const shown = new Set<string>([...live.values()].map((l) => (l.state === "analog" ? "high" : l.state === "float" ? "low" : l.state)));
  const rows = ROWS.filter((r) => shown.has(r));
  if (!rows.length) return null;
  return (
    <div className="live-legend" data-live-legend="">
      <span className="live-legend-title">{m.title}</span>
      <ul aria-label={m.title}>
        {rows.map((r) => (
          <li key={r}>
            <Swatch state={r} palette={palette} />
            {m[r]}
          </li>
        ))}
      </ul>
    </div>
  );
}

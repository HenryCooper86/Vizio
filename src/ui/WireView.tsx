// One wire, as pure SVG (no hooks, no DOM APIs) so the SVG export can render
// it with renderToStaticMarkup. Type is shown by color AND dash pattern, so it
// never depends on color alone. Routes come from routeWires (./routing).

import type { WireType } from "../tables/pinTable";
import type { Flow } from "../checks/flow";
import type { LiveWire } from "../sim/liveWires";
import { LIGHT, type Palette } from "./palette";
import { pathOf, type Point } from "./routing";

type Props = {
  id: string;
  points: Point[]; // from routeWires
  type: WireType;
  selected?: boolean;
  highlighted?: boolean;
  warning?: boolean;
  /** On screen only: moving dashes (and a still arrowhead for reduced motion) in this direction. */
  flow?: Flow;
  /** On screen only, while the console runs (R166): what the wire carries now. */
  live?: LiveWire;
  /** The colours: the screen passes its theme's; exports keep LIGHT. */
  palette?: Palette;
};

/** A PWM wave's dashes: one period of 12 units, its high share the duty, never a dash or gap under 1.5. */
export function pwmDash(duty: number): string {
  const on = Math.min(10.5, Math.max(1.5, duty * 12));
  return `${on} ${12 - on}`;
}

/** Which legend row a live wire is drawn as: the key (LiveLegend.tsx) names exactly these. */
export type LiveLook = "high" | "low" | "pwm" | "drive" | "analog" | "float" | "off" | "bus" | "power" | "ground";

/** How a live wire is drawn (R195): a motor's current and a wire that carries nothing come before its level. */
export function liveLook(live: LiveWire): LiveLook {
  if (live.idle) return "off";
  if (live.drive !== undefined) return "drive";
  return live.state;
}

/**
 * What a live wire draws: a steady tint behind the wire for a supply, ground or a lit signal, and an overlay
 * over it for a signal's state. Only a wave or a motor's current moves, and only along a wire whose way is
 * certain (`flow`); a bus line's dots stay still, since nothing says when it carries traffic.
 */
export function LiveMarks({ d, live, color, palette, behind }: { d: string; live: LiveWire; color: string; palette: Palette; behind: boolean }) {
  const L = palette.live;
  const common = { d, fill: "none", strokeLinejoin: "round" as const, pointerEvents: "none" as const };
  const look = liveLook(live);
  if (behind) {
    if (look === "power") return <path {...common} data-live-glow="" stroke={color} strokeOpacity={0.2} strokeWidth={7} strokeLinecap="round" />;
    if (look === "ground") return <path {...common} data-live-glow="" stroke={L.ground} strokeOpacity={0.16} strokeWidth={7} strokeLinecap="round" />;
    if (look === "high" || look === "pwm" || look === "drive") return <path {...common} data-live-glow="" stroke={L.high} strokeOpacity={0.2} strokeWidth={7} strokeLinecap="round" />;
    return null;
  }
  const march = live.flow ? `wire-live-march wire-live-${live.flow}` : undefined;
  switch (look) {
    case "high":
      return <path {...common} stroke={L.high} strokeWidth={3} strokeLinecap="round" />;
    case "low":
      return <path {...common} stroke={L.low} strokeWidth={2.75} strokeLinecap="round" />;
    case "off":
      // Quiet: a thin faint line (WireView leaves the wire's own colour out under it).
      return <path {...common} data-live-off="" stroke={L.low} strokeOpacity={0.6} strokeWidth={1.75} strokeLinecap="round" />;
    case "float":
      return <path {...common} stroke={L.low} strokeWidth={2.75} strokeDasharray="1 5" strokeLinecap="round" />;
    case "analog":
      return <path {...common} stroke={L.high} strokeOpacity={0.2 + 0.8 * (live.amount ?? 0)} strokeWidth={3} strokeLinecap="round" />;
    case "bus":
      return <path {...common} stroke={L.bus} strokeWidth={3.5} strokeDasharray="0.5 5.5" strokeLinecap="round" />;
    case "pwm":
      return (
        <>
          <path {...common} stroke={L.low} strokeWidth={2.75} />
          <path {...common} className={march} stroke={L.high} strokeWidth={3} strokeDasharray={pwmDash(live.amount ?? 0.5)} />
        </>
      );
    case "drive":
      // A motor's current: wider than a wave, its dashes the share of the supply across the motor.
      return (
        <>
          <path {...common} stroke={L.low} strokeWidth={3} />
          <path {...common} className={march} data-live-drive="" stroke={L.high} strokeWidth={3.75} strokeDasharray={pwmDash(live.drive ?? 1)} />
        </>
      );
    default:
      return null;
  }
}

/** The point halfway along the route and the direction of travel there, in degrees. */
export function midpoint(points: Point[]): { x: number; y: number; angle: number } | null {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  if (total === 0) return null;
  let left = total / 2;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len === 0) continue;
    if (left <= len) {
      const t = left / len;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, angle: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI };
    }
    left -= len;
  }
  return null;
}

export function WireView({ id, points, type, selected = false, highlighted = false, warning = false, flow, live, palette = LIGHT }: Props) {
  const d = pathOf(points);
  const style = palette.wire[type];
  const mid = flow ? midpoint(points) : null;
  const quiet = !!live && liveLook(live) === "off";
  return (
    <g
      data-wire={id}
      data-selected={selected ? "true" : undefined}
      data-highlighted={highlighted ? "true" : undefined}
      data-warning={warning ? "true" : undefined}
      data-live={live ? liveLook(live) : undefined}
    >
      {(selected || highlighted) && (
        <path d={d} fill="none" stroke={palette.accent} strokeOpacity={0.3} strokeWidth={9} strokeLinejoin="round" />
      )}
      {warning && (
        <path d={d} fill="none" stroke={palette.warning} strokeOpacity={0.45} strokeWidth={6} strokeLinejoin="round" />
      )}
      {live && <LiveMarks d={d} live={live} color={style.color} palette={palette} behind />}
      <path
        d={d}
        data-type={type}
        fill="none"
        // A wire that carries nothing now is drawn quiet: its type's colour comes back when the console stops.
        strokeOpacity={quiet ? 0 : undefined}
        stroke={style.color}
        strokeWidth={selected ? 3 : 2.25}
        strokeDasharray={style.dash}
        strokeLinejoin="round"
      />
      {live && <LiveMarks d={d} live={live} color={style.color} palette={palette} behind={false} />}
      {flow && (
        // Show flow: beads, one every 32 units, that travel the way the wire runs (styles.css), each a dot
        // of the wire's colour in a ring of the halo so it stands off the wire's own dashes; a still
        // arrowhead instead where motion is off (reduced motion, a far zoom, a busy diagram).
        <>
          <path d={d} data-flow-halo="" className={`wire-flow wire-flow-${flow}`} fill="none" stroke={palette.halo}
            strokeWidth={7.5} strokeLinecap="round" strokeLinejoin="round" pointerEvents="none" />
          <path d={d} data-flow={flow} className={`wire-flow wire-flow-${flow}`} fill="none" stroke={style.color}
            strokeWidth={4.5} strokeLinecap="round" strokeLinejoin="round" pointerEvents="none" />
        </>
      )}
      {flow && mid && (
        <path
          d="M -5 -4.5 L 5 0 L -5 4.5 Z"
          data-flow-arrow=""
          className="wire-flow-arrow"
          fill={style.color}
          stroke={palette.halo}
          strokeWidth={1}
          strokeLinejoin="round"
          pointerEvents="none"
          transform={`translate(${mid.x} ${mid.y}) rotate(${mid.angle + (flow === "backward" ? 180 : 0)})`}
        />
      )}
      {/* A wider invisible line makes the wire easy to click. */}
      <path d={d} data-hit="" fill="none" stroke="transparent" strokeWidth={12} pointerEvents="stroke" />
    </g>
  );
}

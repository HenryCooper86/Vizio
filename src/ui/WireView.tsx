// One wire, as pure SVG (no hooks, no DOM APIs) so the SVG export can render
// it with renderToStaticMarkup. Type is shown by color AND dash pattern, so it
// never depends on color alone. Routes come from routeWires (./routing).

import type { WireType } from "../tables/pinTable";
import type { Flow } from "../checks/flow";
import { pathOf, type Point } from "./routing";

export const WIRE_STYLE: Record<WireType, { stroke: string; dash?: string; label: string }> = {
  power: { stroke: "#C62828", label: "Power (solid)" },
  ground: { stroke: "#263238", dash: "10 4", label: "Ground (long dashes)" },
  signal: { stroke: "#2E7D32", dash: "3 3", label: "Signal (short dashes)" },
};

const ACCENT = "#4A3FBF";
const WARNING = "#D9731A";

type Props = {
  id: string;
  points: Point[]; // from routeWires
  type: WireType;
  selected?: boolean;
  highlighted?: boolean;
  warning?: boolean;
  /** On screen only: moving dashes (and a still arrowhead for reduced motion) in this direction. */
  flow?: Flow;
};

/** The point halfway along the route and the direction of travel there, in degrees. */
function midpoint(points: Point[]): { x: number; y: number; angle: number } | null {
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

export function WireView({ id, points, type, selected = false, highlighted = false, warning = false, flow }: Props) {
  const d = pathOf(points);
  const style = WIRE_STYLE[type];
  const mid = flow ? midpoint(points) : null;
  return (
    <g
      data-wire={id}
      data-selected={selected ? "true" : undefined}
      data-highlighted={highlighted ? "true" : undefined}
      data-warning={warning ? "true" : undefined}
    >
      {(selected || highlighted) && (
        <path d={d} fill="none" stroke={ACCENT} strokeOpacity={0.3} strokeWidth={9} strokeLinejoin="round" />
      )}
      {warning && (
        <path d={d} fill="none" stroke={WARNING} strokeOpacity={0.45} strokeWidth={6} strokeLinejoin="round" />
      )}
      <path
        d={d}
        data-type={type}
        fill="none"
        stroke={style.stroke}
        strokeWidth={selected ? 3 : 2.25}
        strokeDasharray={style.dash}
        strokeLinejoin="round"
      />
      {flow && (
        <path
          d={d}
          data-flow={flow}
          className={`wire-flow wire-flow-${flow}`}
          fill="none"
          stroke={style.stroke}
          strokeOpacity={0.75}
          strokeWidth={3.5}
          strokeLinecap="round"
          strokeLinejoin="round"
          pointerEvents="none"
        />
      )}
      {flow && mid && (
        <path
          d="M -5 -4.5 L 5 0 L -5 4.5 Z"
          data-flow-arrow=""
          className="wire-flow-arrow"
          fill={style.stroke}
          stroke="#fff"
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

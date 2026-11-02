// One wire, as pure SVG (no hooks, no DOM APIs) so the SVG export can render
// it with renderToStaticMarkup. Type is shown by color AND dash pattern, so it
// never depends on color alone. Routes come from routeWires (./routing).

import type { WireType } from "../tables/pinTable";
import { pathOf, type Point } from "./routing";

export const WIRE_STYLE: Record<WireType, { stroke: string; dash?: string; label: string }> = {
  power: { stroke: "#C62828", label: "Power (solid)" },
  ground: { stroke: "#263238", dash: "10 4", label: "Ground (long dashes)" },
  signal: { stroke: "#2E7D32", dash: "3 3", label: "Signal (short dashes)" },
};

const ACCENT = "#246BCE";
const WARNING = "#E48937";

type Props = {
  id: string;
  points: Point[]; // from routeWires
  type: WireType;
  selected?: boolean;
  highlighted?: boolean;
  warning?: boolean;
};

export function WireView({ id, points, type, selected = false, highlighted = false, warning = false }: Props) {
  const d = pathOf(points);
  const style = WIRE_STYLE[type];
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
      {/* A wider invisible line makes the wire easy to click. */}
      <path d={d} data-hit="" fill="none" stroke="transparent" strokeWidth={12} pointerEvents="stroke" />
    </g>
  );
}

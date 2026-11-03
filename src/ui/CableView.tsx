// One cable between two ports, as pure SVG (no hooks, no DOM APIs) so the SVG
// export can render it with renderToStaticMarkup. A cable is a soft, thick
// band in its port type's colour with a thin core, so it never reads as a
// pin wire. Each end leaves its socket straight down before curving.

import type { Cable, Design, PlacedPart, PortRef } from "../design/types";
import { getPart } from "../parts/catalog";
import { cableTypeFor } from "../parts/ports";
import type { PortDef } from "../parts/types";
import { portPoint } from "./layout";
import { FONT } from "./PartBox";
import { PORT_LOOK } from "./partLook";

const ACCENT = "#4A3FBF";
const WARNING = "#D9731A";
const DROP = 40; // straight run below each socket before the curve
const LABEL_SIZE = 11;

type Point = { x: number; y: number };

/** What it takes to draw one cable: its ends, colour, name and spoken label. */
export type CableShape = { from: Point; to: Point; color: string; name: string; ariaLabel: string };

function findPort(d: Design, ref: PortRef): { part: PlacedPart; port: PortDef } | null {
  const part = d.parts.find((p) => p.id === ref.part);
  const port = part && getPart(part.type)?.ports?.find((p) => p.id === ref.port);
  return part && port ? { part, port } : null;
}

/** "<part name> <port label>", as the maker reads it. */
export function portName(d: Design, ref: PortRef): string {
  const end = findPort(d, ref);
  return end ? `${end.part.name} ${end.port.label}` : ref.port;
}

/** A cable's shape in the design, or null when either end no longer exists. */
export function cableShape(d: Design, cable: Cable): CableShape | null {
  const from = portPoint(d, cable.a);
  const to = portPoint(d, cable.b);
  const a = findPort(d, cable.a);
  const b = findPort(d, cable.b);
  if (!from || !to || !a || !b) return null;
  return {
    from,
    to,
    color: PORT_LOOK[a.port.type].color,
    name: cableTypeFor(a.port.type, b.port.type)?.name ?? "Cable",
    ariaLabel: `Cable: ${portName(d, cable.a)} to ${portName(d, cable.b)}`,
  };
}

/** The cable's curve, and the point halfway along it (for the label). */
export function cablePath(from: Point, to: Point): { d: string; mid: Point } {
  const a = { x: from.x, y: from.y + DROP };
  const b = { x: to.x, y: to.y + DROP };
  // The further apart, the deeper the sag, so the curve stays smooth.
  const sag = Math.max(DROP, Math.hypot(b.x - a.x, b.y - a.y) / 3);
  const c1 = { x: a.x, y: a.y + sag };
  const c2 = { x: b.x, y: b.y + sag };
  const d =
    `M ${from.x} ${from.y} L ${a.x} ${a.y} ` +
    `C ${c1.x} ${c1.y} ${c2.x} ${c2.y} ${b.x} ${b.y} L ${to.x} ${to.y}`;
  // A cubic's point at t = 1/2.
  const mid = { x: (a.x + 3 * c1.x + 3 * c2.x + b.x) / 8, y: (a.y + 3 * c1.y + 3 * c2.y + b.y) / 8 };
  return { d, mid };
}

type Props = CableShape & {
  id: string;
  showLabel?: boolean;
  selected?: boolean;
  highlighted?: boolean;
  warning?: boolean;
  /** For the SVG export: no role, focus stop or ARIA. */
  exporting?: boolean;
};

export function CableView(props: Props) {
  const { id, from, to, color, name, ariaLabel, showLabel = true, selected = false } = props;
  const { highlighted = false, warning = false, exporting = false } = props;
  const { d, mid } = cablePath(from, to);
  // Not a tab stop, like a wire: the pin table and a click select a cable.
  const a11y = !exporting && { role: "button", tabIndex: -1, "aria-label": ariaLabel };
  return (
    <g
      data-cable={id}
      data-selected={selected ? "true" : undefined}
      data-highlighted={highlighted ? "true" : undefined}
      data-warning={warning ? "true" : undefined}
      {...a11y}
    >
      {(selected || highlighted) && (
        <path d={d} fill="none" stroke={ACCENT} strokeOpacity={0.3} strokeWidth={15} strokeLinecap="round" />
      )}
      {warning && (
        <path d={d} fill="none" stroke={WARNING} strokeOpacity={0.45} strokeWidth={12} strokeLinecap="round" />
      )}
      <path d={d} fill="none" stroke={color} strokeOpacity={0.28} strokeWidth={9} strokeLinecap="round" />
      <path d={d} fill="none" stroke={color} strokeWidth={selected ? 3 : 2} strokeLinecap="round" />
      {/* A wider invisible line makes the cable easy to click. */}
      <path d={d} data-hit="" fill="none" stroke="transparent" strokeWidth={14} pointerEvents="stroke" />
      {showLabel && (
        <text
          data-label=""
          x={mid.x}
          y={mid.y + LABEL_SIZE * 0.35}
          fontFamily={FONT}
          fontSize={LABEL_SIZE}
          textAnchor="middle"
          fill="#263238"
          stroke="#FFFFFF"
          strokeWidth={3}
          strokeLinejoin="round"
          paintOrder="stroke"
          pointerEvents="none"
        >
          {name}
        </text>
      )}
    </g>
  );
}

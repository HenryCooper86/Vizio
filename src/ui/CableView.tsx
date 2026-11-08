// One cable between two ports, as pure SVG (no hooks, no DOM APIs) so the SVG
// export can render it with renderToStaticMarkup. A cable is a soft, thick
// band in its port type's colour with a thin core, so it never reads as a
// pin wire. Each end leaves its socket straight down before curving.

import type { Cable, Design, PortRef } from "../design/types";
import { cableName, findPort } from "../design/ports";
import type { Lang } from "../i18n/lang";
import { partText } from "../i18n/partText";
import { UI } from "../i18n/ui";
import { cableTypeFor } from "../parts/ports";
import { portPoint, textWidth } from "./layout";
import { FONT } from "./PartBox";
import { LIGHT, type Palette } from "./palette";
import { portColor } from "./partLook";

const DROP = 40; // straight run below each socket before the curve
const LABEL_SIZE = 11;

type Point = { x: number; y: number };

/** What it takes to draw one cable: its ends, colour, name and spoken label. */
export type CableShape = { from: Point; to: Point; color: string; name: string; ariaLabel: string };

/** "<part name> <port label>", as the maker reads it. */
export function portName(d: Design, ref: PortRef, lang: Lang = "en"): string {
  const end = findPort(d, ref);
  return end ? `${end.part.name} ${partText(lang, end.part.type).port(end.port.id)}` : ref.port;
}

/** A cable's shape in the design (coloured from `palette`), or null when either end no longer exists. */
export function cableShape(d: Design, cable: Cable, lang: Lang = "en", palette: Palette = LIGHT): CableShape | null {
  const from = portPoint(d, cable.a);
  const to = portPoint(d, cable.b);
  const a = findPort(d, cable.a);
  const b = findPort(d, cable.b);
  if (!from || !to || !a || !b) return null;
  return {
    from,
    to,
    color: portColor(a.port.type, palette),
    // The cable type's name in the maker's language; with no type it is just "a cable".
    name: cableTypeFor(a.port.type, b.port.type) ? cableName(d, cable.a, cable.b, lang) : UI[lang].diagram.cableFallback,
    ariaLabel: UI[lang].diagram.cable(portName(d, cable.a, lang), portName(d, cable.b, lang)),
  };
}

/**
 * The cable's curve, the point halfway along it (for the label), and the
 * points that bound it: its two ends, the ends of the straight drops and the
 * curve's control points (a cubic lies inside its control points' hull).
 */
export function cablePath(from: Point, to: Point): { d: string; mid: Point; hull: Point[] } {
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
  return { d, mid, hull: [from, a, c1, c2, b, to] };
}

type Props = CableShape & {
  id: string;
  selected?: boolean;
  highlighted?: boolean;
  warning?: boolean;
  /** For the SVG export: no role, focus stop or ARIA. */
  exporting?: boolean;
  /** The colours: the screen passes its theme's; exports keep LIGHT. */
  palette?: Palette;
};

export function CableView(props: Props) {
  const { id, from, to, color, ariaLabel, selected = false } = props;
  const { highlighted = false, warning = false, exporting = false, palette = LIGHT } = props;
  const { d } = cablePath(from, to);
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
        <path d={d} fill="none" stroke={palette.accent} strokeOpacity={0.3} strokeWidth={15} strokeLinecap="round" />
      )}
      {warning && (
        <path d={d} fill="none" stroke={palette.warning} strokeOpacity={0.45} strokeWidth={12} strokeLinecap="round" />
      )}
      <path d={d} fill="none" stroke={color} strokeOpacity={0.28} strokeWidth={9} strokeLinecap="round" />
      <path d={d} fill="none" stroke={color} strokeWidth={selected ? 3 : 2} strokeLinecap="round" />
      {/* A wider invisible line makes the cable easy to click. */}
      <path d={d} data-hit="" fill="none" stroke="transparent" strokeWidth={14} pointerEvents="stroke" />
    </g>
  );
}

const LABEL_PAD = 3;

type LabelProps = Pick<CableShape, "from" | "to" | "name"> & {
  id: string;
  selected?: boolean;
  highlighted?: boolean;
  warning?: boolean;
  palette?: Palette;
};

/**
 * Where a cable label's backing sits: centred on the cable's midpoint.
 * Its width is textWidth's per-character estimate, not a measured one: the
 * SVG export renders without a DOM and jsdom cannot measure text, so a
 * measured width could not be tested. A label may sit a few pixels loose.
 */
export function cableLabelBox(from: Point, to: Point, name: string): { x: number; y: number; w: number; h: number } {
  const { mid } = cablePath(from, to);
  const w = textWidth(name, LABEL_SIZE) + 2 * LABEL_PAD;
  const h = LABEL_SIZE + 2 * LABEL_PAD;
  return { x: mid.x - w / 2, y: mid.y - h / 2, w, h };
}

/** A cable's name on a backing in the panel colour, drawn above the part boxes so none can hide it. */
export function CableLabel(props: LabelProps) {
  const { id, from, to, name, selected = false, highlighted = false, warning = false, palette = LIGHT } = props;
  const { mid } = cablePath(from, to);
  const box = cableLabelBox(from, to, name);
  // The backing's outline says which cable this is when it is picked or flagged.
  const outline = warning ? palette.warning : selected || highlighted ? palette.accent : "none";
  return (
    <g
      data-cable-label={id}
      data-selected={selected ? "true" : undefined}
      data-highlighted={highlighted ? "true" : undefined}
      data-warning={warning ? "true" : undefined}
      pointerEvents="none"
    >
      <rect
        x={box.x}
        y={box.y}
        width={box.w}
        height={box.h}
        rx={4}
        fill={palette.labelPill}
        stroke={outline}
        strokeWidth={1.5}
      />
      <text
        data-label=""
        x={mid.x}
        y={mid.y + LABEL_SIZE * 0.35}
        fontFamily={FONT}
        fontSize={LABEL_SIZE}
        textAnchor="middle"
        fill={palette.labelText}
      >
        {name}
      </text>
    </g>
  );
}

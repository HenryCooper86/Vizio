// Single source of part-box geometry, shared by the screen and the exports.
// Pure: the same part always gives the same box. Pin positions are relative to
// the part's top-left corner.

import { getPart } from "../parts/catalog";
import { resolvePins, type PinDef } from "../parts/types";
import type { Design, PinRef, PlacedPart } from "../design/types";

export type PinPos = { pin: string; x: number; y: number; side: PinDef["side"] };

export const PIN_SPACING = 20;
export const HEADER_HEIGHT = 36;
export const BOARD_HEADER_HEIGHT = 48;
export const MIN_WIDTH = 168; // room for the icon tile plus a 120 px name
export const MIN_BOARD_WIDTH = 200;
const EDGE = 10; // gap between a side's first pin and the corner

export function partBox(part: PlacedPart): { width: number; height: number; pins: PinPos[] } {
  const def = getPart(part.type);
  const isBoard = def?.category === "Boards";
  const header = isBoard ? BOARD_HEADER_HEIGHT : HEADER_HEIGHT;
  const defs = def ? resolvePins(def, part.settings) : [];

  // Order by group (first appearance), then by the order in the definition.
  const groupOrder: string[] = [];
  for (const p of defs) if (!groupOrder.includes(p.group)) groupOrder.push(p.group);
  const ordered = defs
    .map((p, i) => ({ p, i }))
    .sort((a, b) => groupOrder.indexOf(a.p.group) - groupOrder.indexOf(b.p.group) || a.i - b.i)
    .map((x) => x.p);

  const bySide = (side: PinDef["side"]) => ordered.filter((p) => p.side === side);
  const left = bySide("left");
  const right = bySide("right");
  const top = bySide("top");
  const bottom = bySide("bottom");

  const span = (n: number) => (n ? n * PIN_SPACING + 2 * EDGE - PIN_SPACING : 0);
  const topH = top.length ? PIN_SPACING : 0;
  const bottomH = bottom.length ? PIN_SPACING : 0;

  const width = Math.max(
    isBoard ? MIN_BOARD_WIDTH : MIN_WIDTH,
    span(top.length),
    span(bottom.length),
  );
  const bodyH = Math.max(span(left.length), span(right.length));
  const height = topH + header + bodyH + bottomH;

  const pins: PinPos[] = [];
  top.forEach((p, i) => pins.push({ pin: p.id, side: "top", x: EDGE + i * PIN_SPACING, y: 0 }));
  bottom.forEach((p, i) =>
    pins.push({ pin: p.id, side: "bottom", x: EDGE + i * PIN_SPACING, y: height }),
  );
  left.forEach((p, i) =>
    pins.push({ pin: p.id, side: "left", x: 0, y: topH + header + EDGE + i * PIN_SPACING }),
  );
  right.forEach((p, i) =>
    pins.push({ pin: p.id, side: "right", x: width, y: topH + header + EDGE + i * PIN_SPACING }),
  );
  return { width, height, pins };
}

/** A pin's position on the canvas, or null when the part or pin doesn't exist. */
export function pinPoint(d: Design, ref: PinRef): PinPos | null {
  const part = d.parts.find((p) => p.id === ref.part);
  const pin = part && partBox(part).pins.find((p) => p.pin === ref.pin);
  return part && pin ? { ...pin, x: part.x + pin.x, y: part.y + pin.y } : null;
}

/** The area the parts cover on the canvas, or null for an empty design. */
export function designBounds(d: Design): { x: number; y: number; w: number; h: number } | null {
  if (!d.parts.length) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of d.parts) {
    const { width, height } = partBox(p);
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x + width);
    y1 = Math.max(y1, p.y + height);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

// The bench's pin plates (R194): a wire may end on a pin's real place only
// where a part's shape says which pin is where (`pinSpots`, a header's
// `pinIds` or a board's plated holes, R182). Every other wired pin, and every
// socket a cable goes to, gets a pad on a small labelled plate on the desk in
// front of its part, like the Picture view's dashed pin list, and the wire
// ends there. The plate is not on the part, and nothing here ever guesses
// where a pin is. Pure: the layout reserves the plate's room, the stage draws it.

import type { Design, PlacedPart } from "../design/types";
import { getPart } from "../parts/catalog";
import { shapeOf } from "../parts/shapeData";
import { pinSpots } from "../parts/shapes";
import { resolvePins } from "../parts/types";

/** A pad of a plate: a pin, or a socket a cable goes to. */
export type PlateRow = { kind: "pin" | "port"; id: string };
/** A pad and its middle, in the plate's frame (from its lower-left corner, mm). */
export type PlatePad = PlateRow & { x: number; y: number };
/** A plate on the desk, in the frame the layout puts its part in (mm): its lower-left corner, size and pads. */
export type Plate = { x: number; y: number; w: number; d: number; pads: PlatePad[] };

/** The plate's sizes, mm: a column, a row, the space inside its edge, its heading, its thickness, the gap to its part. */
export const PLATE = { col: 17, row: 4.2, inset: 1.8, head: 4, t: 1.6, gap: 3, pad: 2.2 } as const;

/** The pins of `part` the design wires to, in the part's own order (a pin it no longer has last). */
function wiredPins(design: Design, part: PlacedPart): string[] {
  const ids = new Set<string>();
  for (const w of design.wires) for (const e of [w.a, w.b]) if (e.part === part.id) ids.add(e.pin);
  const def = getPart(part.type);
  const order = def ? resolvePins(def, part.settings).map((p) => p.id) : [];
  return [...order.filter((id) => ids.has(id)), ...[...ids].filter((id) => !order.includes(id))];
}

/** What goes on a part's plate: its wired pins with no documented place, then the sockets its cables go to. Empty: no plate. */
export function plateRows(design: Design, part: PlacedPart): PlateRow[] {
  const shape = shapeOf(part.type);
  const spots = shape ? pinSpots(shape) : new Map<string, never>();
  const ports = new Set<string>();
  for (const c of design.cables) for (const e of [c.a, c.b]) if (e.part === part.id) ports.add(e.port);
  const def = getPart(part.type);
  const portOrder = (def?.ports ?? []).map((p) => p.id);
  return [
    ...wiredPins(design, part)
      .filter((id) => !spots.has(id))
      .map((id): PlateRow => ({ kind: "pin", id })),
    ...[...portOrder.filter((id) => ports.has(id)), ...[...ports].filter((id) => !portOrder.includes(id))].map((id): PlateRow => ({ kind: "port", id })),
  ];
}

/**
 * The plate for `rows`, as wide as its part (`width`, mm) where that holds a
 * column or more, and as many rows deep as the columns need. Its frame's
 * corner is (0, 0); the heading runs along its back edge, nearest the part.
 */
export function plateFor(rows: PlateRow[], width: number): Omit<Plate, "x" | "y"> | null {
  if (!rows.length) return null;
  const fit = Math.max(1, Math.floor((width - 2 * PLATE.inset) / PLATE.col));
  const cols = Math.min(rows.length, fit);
  const down = Math.ceil(rows.length / cols);
  const w = cols * PLATE.col + 2 * PLATE.inset;
  const d = down * PLATE.row + PLATE.head + 2 * PLATE.inset;
  const pads = rows.map((r, i): PlatePad => {
    // Down each column first, as a list is read.
    const c = Math.floor(i / down), k = i % down;
    return { ...r, x: PLATE.inset + c * PLATE.col + PLATE.pad, y: d - PLATE.inset - PLATE.head - (k + 0.5) * PLATE.row };
  });
  return { w, d, pads };
}

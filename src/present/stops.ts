// The presentation's stops (rulings R174): the whole design first, then each
// part in the diagram's reading order (rows top to bottom, left to right
// within a row), the order the 3D bench uses too.

import type { Design } from "../design/types";

export type Stop = { kind: "overview" } | { kind: "part"; id: string; name: string };

/** Parts whose tops are within this many diagram units are one row. */
const ROW_BAND = 120;

export function presentStops(design: Design): Stop[] {
  const parts = [...design.parts].sort((a, b) => Math.floor(a.y / ROW_BAND) - Math.floor(b.y / ROW_BAND) || a.x - b.x);
  return [{ kind: "overview" }, ...parts.map((p): Stop => ({ kind: "part", id: p.id, name: p.name }))];
}

/** The stop `by` steps from `index`, staying inside the list. */
export function stepFrom(index: number, by: number, count: number): number {
  return Math.min(Math.max(0, count - 1), Math.max(0, index + by));
}

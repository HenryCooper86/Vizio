// Where a part goes when no hand places it: the assistant's proposals (R154)
// and the parts "Connect it for me" adds (R185).

import type { Design, PlacedPart } from "../design/types";
import { partBox } from "./layout";

const GAP = 40;
const STEP = 40;

/** A clear spot for a new part: beside `near`, else to the right of everything, walking down until nothing overlaps. */
export function spotFor(d: Design, type: string, near: PlacedPart | undefined): { x: number; y: number } {
  const boxes = d.parts.map((p) => ({ x: p.x, y: p.y, ...partBox(p) }));
  const size = partBox({ id: "", type, name: "", x: 0, y: 0, settings: {} });
  const nearBox = near && boxes[d.parts.indexOf(near)];
  const right = boxes.length ? Math.max(...boxes.map((b) => b.x + b.width)) : 0;
  const top = boxes.length ? Math.min(...boxes.map((b) => b.y)) : 0;
  const start = nearBox ? { x: nearBox.x + nearBox.width + 3 * GAP, y: nearBox.y } : { x: boxes.length ? right + 3 * GAP : 0, y: top };
  const clear = (x: number, y: number) =>
    !boxes.some((o) => x < o.x + o.width + GAP && x + size.width + GAP > o.x && y < o.y + o.height + GAP && y + size.height + GAP > o.y);
  const snap = (n: number) => Math.round(n / 10) * 10;
  for (let col = 0; col < 6; col++)
    for (let row = 0; row < 60; row++) {
      const x = snap(start.x + col * (size.width + 3 * GAP));
      const y = snap(start.y + row * STEP);
      if (clear(x, y)) return { x, y };
    }
  return { x: snap(start.x), y: snap(start.y) };
}

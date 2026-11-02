// Wire routes, as pure geometry shared by the screen and the SVG export.
// Each wire leaves its pins straight out of the box edge, then takes the
// cheapest of a set of orthogonal candidate routes: few part boxes crossed,
// little overlap with wires already routed, few bends, short.

import type { Design } from "../design/types";
import { partBox, pinPoint, type PinPos } from "./layout";

export type Point = { x: number; y: number };
type Box = { x0: number; y0: number; x1: number; y1: number };

export const STUB = 14; // straight run out of the pin before the first bend
const CLEAR = 6; // how close a route may pass a box
const LANE = 8; // spacing between parallel wires sharing a channel

const DIR: Record<PinPos["side"], Point> = {
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  top: { x: 0, y: -1 },
  bottom: { x: 0, y: 1 },
};

/** Drop repeated points and merge straight runs. */
function simplify(pts: Point[]): Point[] {
  const out: Point[] = [];
  for (const p of pts) {
    const last = out.at(-1);
    if (last && last.x === p.x && last.y === p.y) continue;
    const prev = out.at(-2);
    if (prev && last && ((prev.x === last.x && last.x === p.x) || (prev.y === last.y && last.y === p.y))) {
      out[out.length - 1] = p;
      continue;
    }
    out.push(p);
  }
  return out;
}

/** Length of the part of segment p→q inside box b (segments are axis-aligned). */
function inside(p: Point, q: Point, b: Box): number {
  if (p.y === q.y) {
    if (p.y <= b.y0 || p.y >= b.y1) return 0;
    return Math.max(0, Math.min(Math.max(p.x, q.x), b.x1) - Math.max(Math.min(p.x, q.x), b.x0));
  }
  if (p.x <= b.x0 || p.x >= b.x1) return 0;
  return Math.max(0, Math.min(Math.max(p.y, q.y), b.y1) - Math.max(Math.min(p.y, q.y), b.y0));
}

type Seg = { h: boolean; at: number; lo: number; hi: number };
const seg = (p: Point, q: Point): Seg =>
  p.y === q.y
    ? { h: true, at: p.y, lo: Math.min(p.x, q.x), hi: Math.max(p.x, q.x) }
    : { h: false, at: p.x, lo: Math.min(p.y, q.y), hi: Math.max(p.y, q.y) };

function overlap(s: Seg, taken: Seg[]): number {
  let n = 0;
  for (const t of taken) {
    if (t.h !== s.h || Math.abs(t.at - s.at) >= LANE / 2) continue;
    n += Math.max(0, Math.min(s.hi, t.hi) - Math.max(s.lo, t.lo));
  }
  return n;
}

const uniq = (xs: number[]) => [...new Set(xs.map((x) => Math.round(x)))];
const lanes = (v: number) => [v, v - LANE, v + LANE, v - 2 * LANE, v + 2 * LANE];

/** The route for one wire between two pins (canvas coordinates), avoiding `boxes`. */
export function routeWire(
  a: Pick<PinPos, "x" | "y" | "side">,
  b: Pick<PinPos, "x" | "y" | "side">,
  boxes: Box[],
  taken: Seg[] = [],
): Point[] {
  const da = DIR[a.side];
  const db = DIR[b.side];
  const A = { x: a.x + da.x * STUB, y: a.y + da.y * STUB };
  const B = { x: b.x + db.x * STUB, y: b.y + db.y * STUB };

  // Channels: through the ends, halfway, and just outside the boxes the pins sit on.
  const own = boxes.filter((bx) =>
    [a, b].some((p) => p.x >= bx.x0 - 0.5 && p.x <= bx.x1 + 0.5 && p.y >= bx.y0 - 0.5 && p.y <= bx.y1 + 0.5),
  );
  const xs = uniq([
    A.x, B.x, ...lanes((A.x + B.x) / 2),
    ...own.flatMap((bx) => [...lanes(bx.x0 - STUB), ...lanes(bx.x1 + STUB)]),
  ]);
  const ys = uniq([
    A.y, B.y, ...lanes((A.y + B.y) / 2),
    ...own.flatMap((bx) => [...lanes(bx.y0 - STUB), ...lanes(bx.y1 + STUB)]),
  ]);

  const grown = boxes.map((bx) => ({ x0: bx.x0 - CLEAR, y0: bx.y0 - CLEAR, x1: bx.x1 + CLEAR, y1: bx.y1 + CLEAR }));
  let best: Point[] = [A, B];
  let bestCost = Infinity;
  const consider = (c: Point[]) => {
    const pts = simplify(c);
    let cost = 20 * Math.max(0, pts.length - 2); // bends
    // Don't double back along a stub into the pin.
    const first = pts[1];
    if (first && (first.x - A.x) * da.x + (first.y - A.y) * da.y < 0) cost += 300;
    const last = pts.at(-2);
    if (last && (last.x - B.x) * db.x + (last.y - B.y) * db.y < 0) cost += 300;
    for (let i = 1; i < pts.length && cost < bestCost; i++) {
      const p = pts[i - 1];
      const q = pts[i];
      cost += Math.abs(p.x - q.x) + Math.abs(p.y - q.y);
      for (const bx of grown) {
        const n = inside(p, q, bx);
        if (n > 0) cost += 1000 + 4 * n;
      }
      cost += 3 * overlap(seg(p, q), taken);
    }
    if (cost < bestCost) {
      bestCost = cost;
      best = pts;
    }
  };

  consider([A, { x: B.x, y: A.y }, B]);
  consider([A, { x: A.x, y: B.y }, B]);
  for (const x of xs) consider([A, { x, y: A.y }, { x, y: B.y }, B]);
  for (const y of ys) consider([A, { x: A.x, y }, { x: B.x, y }, B]);
  // Routes with four bends only when every simpler one runs behind a box.
  if (bestCost >= 1000) {
    for (const x of xs)
      for (const y of ys) {
        consider([A, { x: A.x, y }, { x, y }, { x, y: B.y }, B]);
        consider([A, { x, y: A.y }, { x, y }, { x: B.x, y }, B]);
      }
  }
  return simplify([{ x: a.x, y: a.y }, ...best, { x: b.x, y: b.y }]);
}

/**
 * The cheap route: straight out of each pin, then one bend (an L) between the
 * stubs. Used for big designs and while a part is being dragged.
 */
export function simpleRoute(a: Pick<PinPos, "x" | "y" | "side">, b: Pick<PinPos, "x" | "y" | "side">): Point[] {
  const da = DIR[a.side];
  const db = DIR[b.side];
  const A = { x: a.x + da.x * STUB, y: a.y + da.y * STUB };
  const B = { x: b.x + db.x * STUB, y: b.y + db.y * STUB };
  // Bend so the first run continues the way the pin points.
  const corner = da.x !== 0 ? { x: B.x, y: A.y } : { x: A.x, y: B.y };
  return simplify([{ x: a.x, y: a.y }, A, corner, B, { x: b.x, y: b.y }]);
}

/** Above this many wires, full routing is too slow to redo on every change. */
export const FULL_ROUTING_MAX_WIRES = 150;

/**
 * Routes for every wire in the design, in wire order. Wires to missing pins
 * are left out. `simple` (or a design with more than FULL_ROUTING_MAX_WIRES
 * wires) uses the cheap straight/L route.
 */
export function routeWires(d: Design, opts: { simple?: boolean } = {}): Map<string, Point[]> {
  const simple = opts.simple || d.wires.length > FULL_ROUTING_MAX_WIRES;
  const boxes = d.parts.map((p) => {
    const { width, height } = partBox(p);
    return { x0: p.x, y0: p.y, x1: p.x + width, y1: p.y + height };
  });
  const taken: Seg[] = [];
  const out = new Map<string, Point[]>();
  for (const w of d.wires) {
    const a = pinPoint(d, w.a);
    const b = pinPoint(d, w.b);
    if (!a || !b) continue;
    if (simple) {
      out.set(w.id, simpleRoute(a, b));
      continue;
    }
    const pts = routeWire(a, b, boxes, taken);
    // Stubs are shared by every wire on a pin, so only the middle counts as taken.
    for (let i = 2; i < pts.length - 1; i++) taken.push(seg(pts[i - 1], pts[i]));
    out.set(w.id, pts);
  }
  return out;
}

const r = (n: number) => Math.round(n * 10) / 10;
export const pathOf = (pts: Point[]) => pts.map((p, i) => `${i ? "L" : "M"}${r(p.x)} ${r(p.y)}`).join(" ");

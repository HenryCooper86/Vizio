// Wire routes, as pure geometry shared by the screen and the SVG export.
// Each wire leaves its pins straight out of the box edge, then takes the
// cheapest of a set of orthogonal candidate routes: few part boxes crossed,
// little overlap with wires already routed, few bends, short.

import type { Design } from "../design/types";
import { partBox, pinPoint, type PinPos } from "./layout";

export type Point = { x: number; y: number };
export type Box = { x0: number; y0: number; x1: number; y1: number };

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

/** A routed run; `g` is its wire's group (wires that share a pin are one group, one net). */
type Seg = { h: boolean; at: number; lo: number; hi: number; g?: number };

// Costs, in pixels of extra length a route would rather take. A run behind a
// box is worst; a run on top of another net's wire reads as a join, so it is
// next; wires of one net may share a run cheaply.
const BOX_COST = 100_000;
const OTHER_NET_COST = 1000;
const OTHER_NET_PER_PX = 40;
const SAME_NET_PER_PX = 3;
/** How many lanes further out than the stub a wire may leave (first) and arrive (second), in the order tried. */
const FURTHER_OUT: [number, number][] = [
  [0, 1], [1, 0], [1, 1], [0, 2], [2, 0], [1, 2], [2, 1], [2, 2], [0, 3], [3, 0], [1, 3], [3, 1], [2, 3], [3, 2], [3, 3],
];
/**
 * How many candidate routes one design may spend on leaving and arriving
 * further out. A tangle with no clean routes at all would otherwise try every
 * one for every wire; past the budget, wires take the best simpler route.
 */
const FURTHER_OUT_BUDGET = 150_000;
const seg = (p: Point, q: Point): Seg =>
  p.y === q.y
    ? { h: true, at: p.y, lo: Math.min(p.x, q.x), hi: Math.max(p.x, q.x) }
    : { h: false, at: p.x, lo: Math.min(p.y, q.y), hi: Math.max(p.y, q.y) };

/**
 * The runs already routed, found by lane: a candidate run is only ever
 * compared with the few runs on its own line, not with every wire.
 */
export class Taken {
  private readonly lanes = new Map<string, Seg[]>();
  /** What is left of FURTHER_OUT_BUDGET for this design. */
  budget = FURTHER_OUT_BUDGET;
  private static key = (h: boolean, bucket: number) => `${h ? "h" : "v"}${bucket}`;
  private static bucket = (at: number) => Math.round(at / LANE);
  constructor(segs: Seg[] = []) {
    for (const s of segs) this.add(s);
  }
  add(s: Seg): void {
    const k = Taken.key(s.h, Taken.bucket(s.at));
    const lane = this.lanes.get(k);
    if (lane) lane.push(s);
    else this.lanes.set(k, [s]);
  }
  /** The runs within half a lane of `s`'s line. */
  *near(s: Seg): Iterable<Seg> {
    const b = Taken.bucket(s.at);
    for (const k of [b - 1, b, b + 1]) for (const t of this.lanes.get(Taken.key(s.h, k)) ?? []) yield t;
  }
}

/** The cost of running `s`, a run of group `g`, along wires already routed. */
function overlapCost(s: Seg, taken: Taken, g: number): number {
  let same = 0;
  let other = 0;
  for (const t of taken.near(s)) {
    if (Math.abs(t.at - s.at) >= LANE / 2) continue;
    const n = Math.max(0, Math.min(s.hi, t.hi) - Math.max(s.lo, t.lo));
    if (t.g === g) same += n;
    else other += n;
  }
  return SAME_NET_PER_PX * same + (other > 0 ? OTHER_NET_COST + OTHER_NET_PER_PX * other : 0);
}

const uniq = (xs: number[]) => [...new Set(xs.map((x) => Math.round(x)))];
const lanes = (v: number) => [v, v - LANE, v + LANE, v - 2 * LANE, v + 2 * LANE];

/** The route for one wire between two pins (canvas coordinates), avoiding `boxes`. */
export function routeWire(
  a: Pick<PinPos, "x" | "y" | "side">,
  b: Pick<PinPos, "x" | "y" | "side">,
  boxes: Box[],
  taken: Taken = new Taken(),
  group = 0,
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
        if (n > 0) cost += BOX_COST + 4 * n;
      }
      cost += overlapCost(seg(p, q), taken, group);
    }
    if (cost < bestCost) {
      bestCost = cost;
      best = pts;
    }
  };

  /** Every candidate between P and Q, which stand `ka` and `kb` lanes further out than A and B. */
  const between = (P: Point, Q: Point, deep: boolean) => {
    const wrap = (mid: Point[]) => consider([A, P, ...mid, Q, B]);
    wrap([{ x: Q.x, y: P.y }]);
    wrap([{ x: P.x, y: Q.y }]);
    for (const x of xs) wrap([{ x, y: P.y }, { x, y: Q.y }]);
    for (const y of ys) wrap([{ x: P.x, y }, { x: Q.x, y }]);
    if (!deep) return;
    for (const x of xs)
      for (const y of ys) {
        wrap([{ x: P.x, y }, { x, y }, { x, y: Q.y }]);
        wrap([{ x, y: P.y }, { x, y }, { x: Q.x, y }]);
      }
  };
  const out = (p: Point, dir: Point, k: number) => ({ x: p.x + dir.x * LANE * k, y: p.y + dir.y * LANE * k });

  between(A, B, false);
  // Routes with four bends only when every simpler one runs behind a box or along another net's wire.
  if (bestCost >= OTHER_NET_COST) between(A, B, true);
  // Still no clean route: the lane just outside a pin is shared by its
  // neighbours' wires, so try leaving and arriving one to three lanes further out.
  for (const [ka, kb] of FURTHER_OUT) {
    if (bestCost < OTHER_NET_COST || taken.budget <= 0) break;
    taken.budget -= 2 * xs.length * ys.length;
    between(out(A, da, ka), out(B, db, kb), true);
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

/** One end of a line to route: its place, the way it leaves, and which pin it is (lines that share one are a net). */
export type RouteEnd = Pick<PinPos, "x" | "y" | "side"> & { key: string };
export type RouteLine = { id: string; a: RouteEnd; b: RouteEnd };

/**
 * Routes for every wire in the design, in wire order. Wires to missing pins
 * are left out. `simple` (or a design with more than FULL_ROUTING_MAX_WIRES
 * wires) uses the cheap straight/L route.
 */
export function routeWires(d: Design, opts: { simple?: boolean } = {}): Map<string, Point[]> {
  const boxes = d.parts.map((p) => {
    const { width, height } = partBox(p);
    return { x0: p.x, y0: p.y, x1: p.x + width, y1: p.y + height };
  });
  const lines: RouteLine[] = [];
  for (const w of d.wires) {
    const a = pinPoint(d, w.a);
    const b = pinPoint(d, w.b);
    if (a && b) lines.push({ id: w.id, a: { ...a, key: `${w.a.part}\0${w.a.pin}` }, b: { ...b, key: `${w.b.part}\0${w.b.pin}` } });
  }
  return routeLines(lines, boxes, { simple: opts.simple || d.wires.length > FULL_ROUTING_MAX_WIRES });
}

/** Routes for any set of lines round `boxes` (the diagram's wires, and the Picture view's, R186). */
export function routeLines(lines: RouteLine[], boxes: Box[], { simple = false }: { simple?: boolean } = {}): Map<string, Point[]> {
  const taken = new Taken();
  const out = new Map<string, Point[]>();
  // Wires that share a pin are one group: they may share a run, others may not.
  const groupOf = new Map<string, number>();
  const find = (g: number): number => (parent[g] === g ? g : (parent[g] = find(parent[g])));
  const parent: number[] = [];
  const groupAt = (key: string) => {
    if (!groupOf.has(key)) {
      groupOf.set(key, parent.length);
      parent.push(parent.length);
    }
    return find(groupOf.get(key)!);
  };
  if (!simple) {
    for (const l of lines) parent[groupAt(l.a.key)] = groupAt(l.b.key);
    // Every wire's way out of its pins is fixed, so those stubs are taken before
    // anything is routed: an earlier wire then keeps off a later wire's pin.
    for (const l of lines)
      for (const end of [l.a, l.b]) {
        const dir = DIR[end.side];
        taken.add({ ...seg(end, { x: end.x + dir.x * STUB, y: end.y + dir.y * STUB }), g: groupAt(end.key) });
      }
  }
  for (const { id, a, b } of lines) {
    if (simple) {
      out.set(id, simpleRoute(a, b));
      continue;
    }
    const g = groupAt(a.key);
    const pts = routeWire(a, b, boxes, taken, g);
    // Every run counts as taken, the runs out of the pins too: once straight
    // runs merge, they are often most of the wire.
    for (let i = 1; i < pts.length; i++) taken.add({ ...seg(pts[i - 1], pts[i]), g });
    out.set(id, pts);
  }
  return out;
}

const r = (n: number) => Math.round(n * 10) / 10;
/** How round a wire's bends are; a short run gets a tighter bend. */
export const BEND_RADIUS = 5;
/**
 * The SVG path of a route, its corners rounded: a wire bends, it doesn't
 * fold, and two wires that cross at right angles no longer look like one
 * that turns. Each corner is a quadratic curve through the corner point,
 * starting and ending up to BEND_RADIUS (or half the run) away from it.
 */
export function pathOf(pts: Point[], radius = BEND_RADIUS): string {
  if (pts.length < 3) return pts.map((p, i) => `${i ? "L" : "M"}${r(p.x)} ${r(p.y)}`).join(" ");
  const toward = (from: Point, to: Point, by: number): Point => {
    const len = Math.hypot(to.x - from.x, to.y - from.y);
    const t = len ? Math.min(by, len / 2) / len : 0;
    return { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t };
  };
  let d = `M${r(pts[0].x)} ${r(pts[0].y)}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const c = pts[i];
    const a = toward(c, pts[i - 1], radius);
    const b = toward(c, pts[i + 1], radius);
    d += ` L${r(a.x)} ${r(a.y)} Q${r(c.x)} ${r(c.y)} ${r(b.x)} ${r(b.y)}`;
  }
  const end = pts[pts.length - 1];
  return `${d} L${r(end.x)} ${r(end.y)}`;
}

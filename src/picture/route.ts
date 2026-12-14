// The Picture view's wires (R186): each one the shortest way round the parts,
// found on a grid of lanes. The diagram's router (src/ui/routing.ts) tries a
// fixed set of shapes, which suits its small boxes; real parts are large and
// uneven, so here the way is searched for (A*). A wire never runs over a part
// while any way round exists, keeps its own lane beside other nets' wires, and
// would rather not cross or bend. Pure geometry, in millimetres.

export type Point = { x: number; y: number };
export type Wall = { x0: number; y0: number; x1: number; y1: number };
/** An end: where the wire comes into the open, the way it faces there, and its net. */
export type Port = { x: number; y: number; dx: number; dy: number; key: string };
export type Line = { id: string; a: Port; b: Port; /** A cable: wires keep further off it. */ thick?: boolean };

/** The straight run out of an end, and the first lane along a wall; then the space from one lane to the next. */
const STUB = 1.6;
const LANE = 1.7;
/** How close to a wall a wire may not come, and how close to another net's wire reads as touching. */
const CLEAR = 1.1;
const TOUCH = 1.35;
const TOUCH_THICK = 2;
/** Grid lines closer than this are one. */
const MERGE = 0.8;

// Costs, in millimetres of extra length a wire would rather take.
const BEND = 5;
const CROSS = 3;
const ALONG = 14; // per mm, beside or on another net's wire
const SAME = 0.4; // per mm, with its own net's: a wire is still better followed alone
const OVER = 60; // per mm, over a part

/** Sorted lines: every one that must be there, and the others where there is room. */
function gridLines(must: number[], may: number[]): number[] {
  const sorted = [...new Set(must.map((v) => Math.round(v * 100) / 100))].sort((a, b) => a - b);
  const out = [...sorted];
  const fits = (v: number) => {
    let lo = 0, hi = out.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (out[m] < v) lo = m + 1;
      else hi = m;
    }
    if ((lo < out.length && out[lo] - v < MERGE) || (lo > 0 && v - out[lo - 1] < MERGE)) return -1;
    return lo;
  };
  for (const v of may) {
    const i = fits(v);
    if (i >= 0) out.splice(i, 0, Math.round(v * 100) / 100);
  }
  return out;
}

/** A binary heap of states by cost. */
class Heap {
  private readonly ids: number[] = [];
  private readonly costs: number[] = [];
  get size() {
    return this.ids.length;
  }
  push(id: number, cost: number): void {
    let i = this.ids.length;
    this.ids.push(id);
    this.costs.push(cost);
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (this.costs[up] <= cost) break;
      this.ids[i] = this.ids[up];
      this.costs[i] = this.costs[up];
      i = up;
    }
    this.ids[i] = id;
    this.costs[i] = cost;
  }
  pop(): number {
    const top = this.ids[0];
    const id = this.ids.pop()!, cost = this.costs.pop()!;
    const n = this.ids.length;
    if (n) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && this.costs[c + 1] < this.costs[c]) c++;
        if (this.costs[c] >= cost) break;
        this.ids[i] = this.ids[c];
        this.costs[i] = this.costs[c];
        i = c;
      }
      this.ids[i] = id;
      this.costs[i] = cost;
    }
    return top;
  }
}

/** The points of a path without those in the middle of a straight run. */
function corners(pts: Point[]): Point[] {
  const out: Point[] = [];
  for (const p of pts) {
    const a = out.at(-2), b = out.at(-1);
    if (b && b.x === p.x && b.y === p.y) continue;
    if (a && b && ((a.x === b.x && b.x === p.x) || (a.y === b.y && b.y === p.y))) out.pop();
    out.push(p);
  }
  return out;
}

/** Straight out of each end and one corner between: for a part being dragged, and for a design with too many wires. */
export function quickLine(l: Line): Point[] {
  const A = { x: l.a.x + l.a.dx * STUB, y: l.a.y + l.a.dy * STUB }, B = { x: l.b.x + l.b.dx * STUB, y: l.b.y + l.b.dy * STUB };
  return corners([{ x: l.a.x, y: l.a.y }, A, l.a.dx ? { x: B.x, y: A.y } : { x: A.x, y: B.y }, B, { x: l.b.x, y: l.b.y }]);
}

/** The way of every line round `walls`, by id. */
export function routePicture(lines: Line[], walls: Wall[]): Map<string, Point[]> {
  const out = new Map<string, Point[]>();
  if (!lines.length) return out;
  const stub = (p: Port): Point => ({ x: Math.round((p.x + p.dx * STUB) * 100) / 100, y: Math.round((p.y + p.dy * STUB) * 100) / 100 });
  const stubs = lines.flatMap((l) => [stub(l.a), stub(l.b)]);
  // The lanes: nearest the walls first, so those are kept where two would share a place.
  const lanes = walls.length > 60 ? 4 : 6;
  const mayX: number[] = [], mayY: number[] = [];
  for (let k = 0; k < lanes; k++)
    for (const w of walls) {
      mayX.push(w.x0 - STUB - k * LANE, w.x1 + STUB + k * LANE);
      mayY.push(w.y0 - STUB - k * LANE, w.y1 + STUB + k * LANE);
    }
  const xs = gridLines(stubs.map((p) => p.x), mayX), ys = gridLines(stubs.map((p) => p.y), mayY);
  const nx = xs.length, ny = ys.length, n = nx * ny;
  const ix = new Map(xs.map((v, i) => [v, i])), iy = new Map(ys.map((v, i) => [v, i]));

  // What an edge to the right (h) or down (v) of a node runs over: a wall, and other wires.
  const hWall = new Uint8Array(n), vWall = new Uint8Array(n);
  for (const w of walls) {
    const [x0, x1, y0, y1] = [w.x0 - CLEAR, w.x1 + CLEAR, w.y0 - CLEAR, w.y1 + CLEAR];
    for (let j = 0; j < ny; j++) {
      const y = ys[j], yNext = ys[j + 1] ?? y;
      if (yNext <= y0 || y >= y1) continue;
      for (let i = 0; i < nx; i++) {
        const x = xs[i], xNext = xs[i + 1] ?? x;
        if (xNext <= x0 || x >= x1) continue;
        if (y > y0) hWall[j * nx + i] = 1;
        if (x > x0) vWall[j * nx + i] = 1;
      }
    }
  }
  // The net beside each edge (0: none, -1: several), and how many wires cross it.
  const hNet = new Int32Array(n), vNet = new Int32Array(n);
  const hCross = new Uint8Array(n), vCross = new Uint8Array(n);
  const take = (p: Point, q: Point, net: number, touch: number) => {
    const flat = p.y === q.y;
    const [lo, hi] = flat ? [Math.min(p.x, q.x), Math.max(p.x, q.x)] : [Math.min(p.y, q.y), Math.max(p.y, q.y)];
    const at = flat ? p.y : p.x;
    const [along, across] = flat ? [xs, ys] : [ys, xs];
    const [beside, over] = flat ? [hNet, vCross] : [vNet, hCross];
    const node = (a: number, c: number) => (flat ? c * nx + a : a * nx + c);
    for (let c = 0; c < across.length; c++) {
      const next = across[c + 1] ?? across[c];
      const near = Math.abs(across[c] - at) < touch;
      const crossed = across[c] <= at && next > at;
      if (!near && !crossed) continue;
      for (let a = 0; a < along.length; a++) {
        const end = along[a + 1] ?? along[a];
        const k = node(a, c);
        if (near && end > lo && along[a] < hi) beside[k] = beside[k] === 0 || beside[k] === net ? net : -1;
        if (crossed && along[a] >= lo && along[a] <= hi) over[k]++;
      }
    }
  };

  // Lines that share an end are one net.
  const boss = new Map<string, string>();
  const root = (k: string): string => {
    let r = k;
    while (boss.has(r) && boss.get(r) !== r) r = boss.get(r)!;
    return r;
  };
  for (const l of lines) boss.set(root(l.a.key), root(l.b.key));
  const ids = new Map<string, number>();
  const netOf = (l: Line) => {
    const r = root(l.a.key);
    if (!ids.has(r)) ids.set(r, ids.size + 1);
    return ids.get(r)!;
  };
  // The way out of every pin is fixed, so it is taken before anything is routed.
  for (const l of lines) for (const p of [l.a, l.b]) take({ x: p.dx ? p.x : stub(p).x, y: p.dy ? p.y : stub(p).y }, stub(p), netOf(l), TOUCH);

  // States: a node, and whether the wire is running level (0) or upright (1) there.
  const cost = new Float64Array(2 * n), from = new Int32Array(2 * n), seen = new Int32Array(2 * n);
  const search = (a: Port, b: Port, net: number, round: number): Point[] => {
    const A = stub(a), B = stub(b);
    const start = iy.get(A.y)! * nx + ix.get(A.x)!, goal = iy.get(B.y)! * nx + ix.get(B.x)!;
    const heap = new Heap();
    const visit = (s: number, c: number, f: number) => {
      if (seen[s] === round && cost[s] <= c) return;
      seen[s] = round;
      cost[s] = c;
      from[s] = f;
      const node = s >> 1;
      heap.push(s, c + Math.abs(xs[node % nx] - B.x) + Math.abs(ys[(node / nx) | 0] - B.y));
    };
    const first = 2 * start + (a.dx ? 0 : 1), last = b.dx ? 0 : 1;
    visit(first, 0, -1);
    const done = new Set<number>();
    while (heap.size) {
      const s = heap.pop();
      if (done.has(s)) continue;
      done.add(s);
      const node = s >> 1, way = s & 1;
      if (node === goal) {
        if (way === last || s === first) {
          const path: Point[] = [];
          for (let t = s; t >= 0; t = from[t]) path.push({ x: xs[(t >> 1) % nx], y: ys[((t >> 1) / nx) | 0] });
          return path.reverse();
        }
        visit(2 * goal + last, cost[s] + BEND, s);
        continue;
      }
      const i = node % nx, j = (node / nx) | 0, c = cost[s];
      const step = (to: number, edge: number, len: number, turn: 0 | 1) => {
        const [wall, beside, cross] = turn ? [vWall, vNet, vCross] : [hWall, hNet, hCross];
        let add = len + (turn === way ? 0 : BEND);
        if (wall[edge]) add += OVER * len;
        if (beside[edge]) add += (beside[edge] === net ? SAME : ALONG) * len;
        add += CROSS * cross[edge];
        visit(2 * to + turn, c + add, s);
      };
      // Not straight back into the end it came out of.
      const out = node === start;
      if (i + 1 < nx && !(out && a.dx < 0)) step(node + 1, node, xs[i + 1] - xs[i], 0);
      if (i > 0 && !(out && a.dx > 0)) step(node - 1, node - 1, xs[i] - xs[i - 1], 0);
      if (j + 1 < ny && !(out && a.dy < 0)) step(node + nx, node, ys[j + 1] - ys[j], 1);
      if (j > 0 && !(out && a.dy > 0)) step(node - nx, node - nx, ys[j] - ys[j - 1], 1);
    }
    return [A, B];
  };

  // Cables first, as they need the most room; then short wires, which have the fewest ways to go.
  const order = [...lines].sort((p, q) => Number(!!q.thick) - Number(!!p.thick) || Math.hypot(p.a.x - p.b.x, p.a.y - p.b.y) - Math.hypot(q.a.x - q.b.x, q.a.y - q.b.y) || (p.id < q.id ? -1 : 1));
  order.forEach((l, k) => {
    const net = netOf(l);
    const mid = corners(search(l.a, l.b, net, k + 1));
    for (let i = 1; i < mid.length; i++) take(mid[i - 1], mid[i], net, l.thick ? TOUCH_THICK : TOUCH);
    out.set(l.id, corners([{ x: l.a.x, y: l.a.y }, ...mid, { x: l.b.x, y: l.b.y }]));
  });
  return out;
}

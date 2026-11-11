// Every shipped example routes cleanly: no wire runs behind a part, and wires
// of different nets never lie on top of each other (they would read as joined).

import { describe, expect, it } from "vitest";
import { buildNets, pinKey } from "../checks/nets";
import type { Design } from "../design/types";
import { EXAMPLES } from "../examples";
import { partBox } from "./layout";
import { routeWires, type Point } from "./routing";

type Run = { h: boolean; at: number; lo: number; hi: number };
const runs = (pts: Point[]): Run[] =>
  pts.slice(1).map((q, i) => {
    const p = pts[i];
    return p.y === q.y
      ? { h: true, at: p.y, lo: Math.min(p.x, q.x), hi: Math.max(p.x, q.x) }
      : { h: false, at: p.x, lo: Math.min(p.y, q.y), hi: Math.max(p.y, q.y) };
  });

export function routingFaults(d: Design): { overlapPx: number; crossings: number; pairs: string[] } {
  const routes = routeWires(d);
  const netOf = new Map<string, string>();
  for (const n of buildNets(d)) for (const p of n.pins) netOf.set(pinKey(p.ref), n.id);
  const wires = d.wires.filter((w) => routes.has(w.id)).map((w) => ({ id: w.id, net: netOf.get(pinKey(w.a)), runs: runs(routes.get(w.id)!) }));
  let overlapPx = 0;
  const pairs: string[] = [];
  for (let i = 0; i < wires.length; i++)
    for (let j = i + 1; j < wires.length; j++) {
      if (wires[i].net === wires[j].net) continue;
      let px = 0;
      for (const s of wires[i].runs)
        for (const t of wires[j].runs)
          if (s.h === t.h && Math.abs(s.at - t.at) < 1) px += Math.max(0, Math.min(s.hi, t.hi) - Math.max(s.lo, t.lo));
      if (px > 0) {
        overlapPx += px;
        pairs.push(`${wires[i].id}/${wires[j].id}:${px}`);
      }
    }
  let crossings = 0;
  for (const w of wires)
    for (const s of w.runs)
      for (const p of d.parts) {
        const { width, height } = partBox(p);
        const [a0, a1, b0, b1] = s.h ? [p.y, p.y + height, p.x, p.x + width] : [p.x, p.x + width, p.y, p.y + height];
        if (s.at > a0 + 0.5 && s.at < a1 - 0.5 && Math.min(s.hi, b1) - Math.max(s.lo, b0) > 0.5) crossings++;
      }
  return { overlapPx, crossings, pairs };
}

describe("routing the examples", () => {
  it.each(EXAMPLES.map((e) => [e.id, e] as const))("%s: no wire behind a part, none on another net's wire", (_id, e) => {
    const f = routingFaults(e.build("en"));
    expect(f.crossings).toBe(0);
    expect(f.pairs).toEqual([]);
  });
});

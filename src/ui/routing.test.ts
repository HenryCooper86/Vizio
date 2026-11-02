import { describe, expect, it } from "vitest";
import { obstacleCar } from "../examples/obstacleCar";
import { partBox, pinPoint } from "./layout";
import { addPart, addWire } from "../design/commands";
import { newDesign } from "../design/schema";
import type { Design } from "../design/types";
import { FULL_ROUTING_MAX_WIRES, routeWire, routeWires, simpleRoute, STUB, type Point } from "./routing";

const segments = (pts: Point[]) => pts.slice(1).map((q, i) => [pts[i], q] as const);

describe("routeWires", () => {
  const d = obstacleCar();
  const routes = routeWires(d);

  it("routes every wire pin to pin with straight, axis-aligned runs", () => {
    expect(routes.size).toBe(d.wires.length);
    for (const w of d.wires) {
      const pts = routes.get(w.id)!;
      const a = pinPoint(d, w.a)!;
      const b = pinPoint(d, w.b)!;
      expect(pts[0]).toEqual({ x: a.x, y: a.y });
      expect(pts.at(-1)).toEqual({ x: b.x, y: b.y });
      for (const [p, q] of segments(pts)) expect(p.x === q.x || p.y === q.y).toBe(true);
    }
  });

  it("keeps the example's wires out from behind part boxes", () => {
    for (const w of d.wires) {
      const pts = routes.get(w.id)!;
      // Skip the stubs at each end: they start on the box edge.
      for (const [p, q] of segments(pts).slice(1, -1)) {
        for (const part of d.parts) {
          const { width, height } = partBox(part);
          const midX = (p.x + q.x) / 2;
          const midY = (p.y + q.y) / 2;
          const crosses =
            (p.y === q.y && p.y > part.y && p.y < part.y + height &&
              Math.max(p.x, q.x) > part.x && Math.min(p.x, q.x) < part.x + width) ||
            (p.x === q.x && p.x > part.x && p.x < part.x + width &&
              Math.max(p.y, q.y) > part.y && Math.min(p.y, q.y) < part.y + height);
          expect(crosses, `${w.id} crosses ${part.name} near ${midX},${midY}`).toBe(false);
        }
      }
    }
  });

  it("leaves pins straight out of the box edge", () => {
    const pts = routeWire({ x: 100, y: 100, side: "right" }, { x: 300, y: 200, side: "left" }, []);
    // The first and last runs go straight out (merged with the next run when it continues the same way).
    expect(pts[1].y).toBe(100);
    expect(pts[1].x).toBeGreaterThanOrEqual(100 + STUB);
    expect(pts.at(-2)!.y).toBe(200);
    expect(pts.at(-2)!.x).toBeLessThanOrEqual(300 - STUB);
    // Never doubles back into a box from the wrong side.
    const up = routeWire({ x: 100, y: 100, side: "top" }, { x: 100, y: 300, side: "bottom" }, []);
    expect(up[1]).toEqual({ x: 100, y: 100 - STUB });
  });

  it("is deterministic", () => {
    // Part and wire ids are random, so compare the routes themselves.
    expect([...routeWires(obstacleCar()).values()]).toEqual([...routeWires(obstacleCar()).values()]);
  });
});

// I10: big designs and drags use a cheap straight/L route.
describe("cheap routing", () => {
  /** A grid of servos and Unos with `wires` signal wires between them. */
  function big(wires: number): Design {
    let d = newDesign("Big");
    const unos: string[] = [];
    const servos: string[] = [];
    for (let i = 0; i < 20; i++) {
      const u = addPart(d, "arduino-uno-r3", { x: (i % 5) * 400, y: Math.floor(i / 5) * 400 });
      d = u.design;
      unos.push(u.partId!);
    }
    for (let i = 0; i < 180; i++) {
      const s = addPart(d, "sg90", { x: (i % 15) * 140, y: 1800 + Math.floor(i / 15) * 120 });
      d = s.design;
      servos.push(s.partId!);
    }
    const pins = ["vplus", "gnd", "signal"];
    let n = 0;
    for (let i = 0; n < wires; i++) {
      const r = addWire(
        d,
        { part: servos[i % servos.length], pin: pins[Math.floor(i / servos.length) % 3] },
        { part: unos[i % unos.length], pin: `d${i % 14}` },
      );
      if (r.wireId) {
        d = r.design;
        n++;
      }
    }
    return d;
  }

  it("a simple route is the pin stubs joined by at most one bend", () => {
    const pts = simpleRoute({ x: 100, y: 100, side: "right" }, { x: 300, y: 200, side: "left" });
    expect(pts[0]).toEqual({ x: 100, y: 100 });
    expect(pts.at(-1)).toEqual({ x: 300, y: 200 });
    expect(pts.length).toBeLessThanOrEqual(6);
    for (const [p, q] of segments(pts)) expect(p.x === q.x || p.y === q.y).toBe(true);
  });

  it("uses full routing up to the limit and simple routes above it", () => {
    const d = obstacleCar();
    const simple = routeWires(d, { simple: true });
    expect([...routeWires(d).values()]).not.toEqual([...simple.values()]);
    const crowded = big(FULL_ROUTING_MAX_WIRES + 1);
    const auto = routeWires(crowded);
    const cheap = routeWires(crowded, { simple: true });
    expect([...auto.values()]).toEqual([...cheap.values()]);
  });

  it("routes 600 wires quickly", () => {
    const d = big(600);
    expect(d.wires).toHaveLength(600);
    const t0 = performance.now();
    const routes = routeWires(d);
    const ms = performance.now() - t0;
    expect(routes.size).toBe(600);
    expect(ms).toBeLessThan(200);
  });
});

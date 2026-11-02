import { describe, expect, it } from "vitest";
import { obstacleCar } from "../examples/obstacleCar";
import { partBox, pinPoint } from "./layout";
import { routeWire, routeWires, STUB, type Point } from "./routing";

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

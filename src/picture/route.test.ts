// The Picture view's router (R186): round the parts, each net in its own lane.
import { describe, expect, it } from "vitest";
import { quickLine, routePicture, type Line, type Port } from "./route";

const port = (x: number, y: number, dx: number, dy: number, key = `${x},${y}`): Port => ({ x, y, dx, dy, key });
const wall = (x0: number, y0: number, x1: number, y1: number) => ({ x0, y0, x1, y1 });

describe("routePicture", () => {
  it("goes straight where it can, and only level and upright", () => {
    const [pts] = [...routePicture([{ id: "w", a: port(0, 0, 1, 0), b: port(40, 0, -1, 0) }], []).values()];
    expect(pts).toEqual([{ x: 0, y: 0 }, { x: 40, y: 0 }]);
    const bent = routePicture([{ id: "w", a: port(0, 0, 1, 0), b: port(40, 20, -1, 0) }], [wall(-20, -10, 0, 10), wall(40, 10, 60, 30)]).get("w")!;
    for (let i = 1; i < bent.length; i++) expect(bent[i].x === bent[i - 1].x || bent[i].y === bent[i - 1].y).toBe(true);
    expect(bent.length).toBe(4);
  });

  it("goes round a part in its way", () => {
    const block = wall(15, -20, 25, 20);
    const pts = routePicture([{ id: "w", a: port(0, 0, 1, 0), b: port(40, 0, -1, 0) }], [wall(-10, -5, 0, 5), block, wall(40, -5, 50, 5)]).get("w")!;
    for (let i = 1; i < pts.length; i++) {
      const [p, q] = [pts[i - 1], pts[i]];
      const hits = Math.min(p.x, q.x) < block.x1 && Math.max(p.x, q.x) > block.x0 && Math.min(p.y, q.y) < block.y1 && Math.max(p.y, q.y) > block.y0;
      expect(hits, `${JSON.stringify(p)} ${JSON.stringify(q)}`).toBe(false);
    }
  });

  it("gives two nets that go the same way a lane each", () => {
    const lines: Line[] = [0, 2.54, 5.08].map((y, i) => ({ id: `w${i}`, a: port(0, y, 1, 0), b: port(60, 30 + y, -1, 0) }));
    const routes = routePicture(lines, [wall(-10, -5, 0, 10), wall(60, 25, 70, 40)]);
    const upright = lines.map((l) => {
      const pts = routes.get(l.id)!;
      return pts.find((p, i) => i > 0 && pts[i - 1].x === p.x && Math.abs(pts[i - 1].y - p.y) > 10)!.x;
    });
    for (const [i, x] of upright.entries()) for (const y of upright.slice(i + 1)) expect(Math.abs(x - y)).toBeGreaterThanOrEqual(1.35);
  });

  it("still joins two ends that are walled in", () => {
    const pts = routePicture([{ id: "w", a: port(5, 5, 1, 0), b: port(30, 5, -1, 0) }], [wall(0, 0, 40, 10)]).get("w")!;
    expect(pts[0]).toEqual({ x: 5, y: 5 });
    expect(pts.at(-1)).toEqual({ x: 30, y: 5 });
  });

  it("has nothing to do for no wires", () => expect(routePicture([], []).size).toBe(0));
});

describe("quickLine", () => {
  it("leaves each end the way it faces, with one corner between", () => {
    const pts = quickLine({ id: "w", a: port(0, 0, 1, 0), b: port(20, 20, 0, 1) });
    expect(pts[1].y).toBe(0);
    expect(pts.at(-2)!.x).toBe(20);
  });
});

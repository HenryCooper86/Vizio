import { describe, expect, it } from "vitest";
import { boundingSphere, fitCamera, fitDistance, type Vec3 } from "./framing";

/** Projects a point for a camera at `position` looking at `target`, y up: x and y in units of the half field of view (1 is the edge). */
function project(p: Vec3, position: Vec3, target: Vec3, vfov: number, aspect: number) {
  const f = [target[0] - position[0], target[1] - position[1], target[2] - position[2]];
  const fl = Math.hypot(...f);
  const fwd = f.map((x) => x / fl);
  let r = [-fwd[2], 0, fwd[0]]; // fwd x up(0,1,0) up to sign
  const rl = Math.hypot(...r);
  r = r.map((x) => x / rl);
  const up = [r[1] * fwd[2] - r[2] * fwd[1], r[2] * fwd[0] - r[0] * fwd[2], r[0] * fwd[1] - r[1] * fwd[0]];
  const d = [p[0] - position[0], p[1] - position[1], p[2] - position[2]];
  const depth = d[0] * fwd[0] + d[1] * fwd[1] + d[2] * fwd[2];
  const t = Math.tan((vfov * Math.PI) / 360);
  return {
    depth,
    x: (d[0] * r[0] + d[1] * r[1] + d[2] * r[2]) / (depth * t * aspect),
    y: (d[0] * up[0] + d[1] * up[1] + d[2] * up[2]) / (depth * t),
  };
}

describe("framing", () => {
  it("the bounding sphere of a box", () => {
    expect(boundingSphere([0, 0, 0], [2, 2, 2]).center).toEqual([1, 1, 1]);
    expect(boundingSphere([0, 0, 0], [2, 0, 0]).radius).toBe(1);
  });

  it("a sphere fits the narrower field of view", () => {
    // 40° tall, square: sin(20°) = r * margin / d
    expect(fitDistance(1, 40, 1, 1)).toBeCloseTo(1 / Math.sin((20 * Math.PI) / 180), 6);
    // a tall, narrow view is limited by its width, so it stands farther back than a wide one
    expect(fitDistance(1, 40, 0.5)).toBeGreaterThan(fitDistance(1, 40, 2));
  });

  const boxes: [Vec3, Vec3][] = [
    [[-0.2, 0, -0.3], [0.2, 0.4, 0.1]], // a small arm
    [[-0.5, 0, -0.25], [0.5, 0.7, 0.25]], // a dog
    [[-1, 0, -1], [3, 2.5, 1]], // a long arm
  ];
  const dir: Vec3[] = [[0.6, 0.3, 0.5], [1, 0.4, 0.8], [5, 2, -3]];

  it("every corner of the box is in view, and the fit is close", () => {
    for (const [min, max] of boxes)
      for (const aspect of [0.6, 1, 1.8, 3])
        for (const d of dir) {
          const f = fitCamera(min, max, d, 40, aspect);
          let worst = 0;
          for (const x of [min[0], max[0]])
            for (const y of [min[1], max[1]])
              for (const z of [min[2], max[2]]) {
                const p = project([x, y, z], f.position, f.target, 40, aspect);
                expect(p.depth).toBeGreaterThan(0);
                expect(Math.abs(p.x)).toBeLessThanOrEqual(1);
                expect(Math.abs(p.y)).toBeLessThanOrEqual(1);
                worst = Math.max(worst, Math.abs(p.x), Math.abs(p.y));
              }
          // the margin is about 12%: the extreme corner sits just inside the edge
          expect(worst).toBeGreaterThan(0.8);
        }
  });

  it("looks from the side the direction names, at the box's centre", () => {
    const f = fitCamera([0, 0, 0], [2, 2, 2], [0, 0, 1], 40, 1);
    expect(f.target).toEqual([1, 1, 1]);
    expect(f.position[0]).toBeCloseTo(1);
    expect(f.position[1]).toBeCloseTo(1);
    expect(f.position[2]).toBeGreaterThan(1);
  });

  it("a view from straight above still has a camera", () => {
    const f = fitCamera([0, 0, 0], [1, 1, 1], [0, 1, 0], 40, 1);
    expect(Number.isFinite(f.distance)).toBe(true);
    expect(f.distance).toBeGreaterThan(0);
  });
});

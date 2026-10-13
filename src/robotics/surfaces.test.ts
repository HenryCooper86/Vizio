import { expect, it } from "vitest";
import { shell, ellipsoid, taperedLink, trackBelt } from "./surfaces";
import { solidFaces } from "./primitives";
import { cross, dot, subtract } from "./math";
it("builds closed outward surfaces with finite bevels and the requested envelope", () => {
  for (const solid of [
    shell("case", [2, 4, 6]),
    ellipsoid("joint", [2, 4, 6]),
    trackBelt("track", [2, 4, 6]),
  ]) {
    const faces = solidFaces(solid),
      edges = new Map<string, number>();
    expect(
      faces
        .flat()
        .some(
          (v) =>
            Math.abs(v[0]) === 1 &&
            Math.abs(v[1]) === 2 &&
            Math.abs(v[2]) === 3,
        ),
    ).toBe(false);
    for (const f of faces) {
      expect(
        dot(cross(subtract(f[1], f[0]), subtract(f[2], f[0])), f[0]),
      ).toBeGreaterThan(0);
      for (let i = 0; i < f.length; i++) {
        const a = f[i].map((v) => v.toFixed(8)).join(","),
          b = f[(i + 1) % f.length].map((v) => v.toFixed(8)).join(",");
        const k = [a, b].sort().join("|");
        edges.set(k, (edges.get(k) ?? 0) + 1);
      }
    }
    expect([...edges.values()].every((n) => n === 2)).toBe(true);
    for (let i = 0; i < 3; i++) {
      expect(Math.max(...faces.flat().map((v) => v[i]))).toBeCloseTo(
        [1, 2, 3][i],
      );
      expect(Math.min(...faces.flat().map((v) => v[i]))).toBeCloseTo(
        -[1, 2, 3][i],
      );
    }
  }
});
it("aligns a tapered link between arbitrary endpoints without losing its cap centers", () => {
  const pts = solidFaces(
    taperedLink("link", [0, 0, 0], [0, 0, 2], 0.2, 0.1),
  ).flat();
  expect(Math.min(...pts.map((v) => v[2]))).toBeCloseTo(0);
  expect(Math.max(...pts.map((v) => v[2]))).toBeCloseTo(2);
  expect(
    Math.max(...pts.filter((v) => v[2] < 1).map((v) => Math.abs(v[0]))),
  ).toBeGreaterThan(
    Math.max(...pts.filter((v) => v[2] > 1).map((v) => Math.abs(v[0]))),
  );
});
it("gives the track a straight ground contact between rounded sprocket ends", () => {
  const points = solidFaces(trackBelt("belt", [0.13, 0.22, 0.87])).flat();
  const contact = points.filter((p) => Math.abs(p[1] + 0.11) < 1e-7);
  expect(
    Math.max(...contact.map((v) => v[2])) -
      Math.min(...contact.map((v) => v[2])),
  ).toBeCloseTo(0.65);
});

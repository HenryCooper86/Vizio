// @vitest-environment node
// The case's solids made by the real engine (manifold-3d's wasm, in node).

import { beforeAll, describe, expect, it } from "vitest";
import type { ManifoldToplevel } from "manifold-3d";
import { BODIES } from "../parts/bodies";
import { caseSolids, loadManifold } from "./caseMesh";
import { DEFAULT_CASE, PRINT, planCase } from "./enclosure";
import { binaryStl, type TriMesh } from "./stl";

let wasm: ManifoldToplevel;
beforeAll(async () => {
  wasm = await loadManifold();
});

function bounds(m: TriMesh) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < m.positions.length; i += 3)
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], m.positions[i + k]);
      max[k] = Math.max(max[k], m.positions[i + k]);
    }
  return { min, max };
}

/** Closed: every edge is shared by exactly two triangles, once each way. */
function closed(m: TriMesh): boolean {
  const edges = new Map<string, number>();
  const ix = m.indices;
  for (let t = 0; t < ix.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const key = `${ix[t + k]},${ix[t + ((k + 1) % 3)]}`;
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
  for (const [key, n] of edges) {
    const [a, b] = key.split(",");
    if (n !== 1 || edges.get(`${b},${a}`) !== 1) return false;
  }
  return true;
}

describe("caseSolids (R165)", () => {
  for (const id of Object.keys(BODIES))
    it(`makes a closed base and lid for the ${id}`, () => {
      const plan = planCase(BODIES[id], { ...DEFAULT_CASE, ledHoles: 2 });
      const s = caseSolids(wasm, plan);
      expect(closed(s.display.base)).toBe(true);
      expect(closed(s.display.lid)).toBe(true);
      if (s.display.pipes) expect(closed(s.display.pipes)).toBe(true);
      expect(s.volumes.base).toBeGreaterThan(0);
      expect(s.volumes.lid).toBeGreaterThan(0);
      // The base's outside is the plan's, rounded corners and all within it.
      const b = bounds(s.display.base);
      expect(b.min[0]).toBeCloseTo(-PRINT.wall, 1);
      expect(b.max[0]).toBeCloseTo(plan.inner.length + PRINT.wall, 1);
      expect(b.min[2]).toBeCloseTo(-PRINT.floor, 1);
      expect(b.max[2]).toBeCloseTo(plan.inner.height, 1);
      // Laid flat for printing.
      expect(bounds(s.print.base).min[2]).toBeCloseTo(0, 3);
      expect(bounds(s.print.lid).min[2]).toBeCloseTo(0, 3);
    });

  it("gives the Uno three light pipes, each a rod and a head, laid on their heads to print", () => {
    const s = caseSolids(wasm, planCase(BODIES["arduino-uno-r3"]));
    const rod = Math.PI * (PRINT.pipe.d / 2) ** 2;
    expect(s.volumes.pipes).toBeGreaterThan(3 * rod * 10);
    expect(bounds(s.print.pipes!).min[2]).toBeCloseTo(0, 3);
  });

  it("cuts the lid's holes: a lid with them weighs less than one without", () => {
    const plan = planCase(BODIES["arduino-uno-r3"]);
    const plain = caseSolids(wasm, { ...plan, lidHoles: [] });
    const holed = caseSolids(wasm, plan);
    expect(holed.volumes.lid).toBeLessThan(plain.volumes.lid);
  });

  it("writes an STL a slicer can read: the count matches the triangles", () => {
    const s = caseSolids(wasm, planCase(BODIES["pi-pico-2"]));
    const stl = binaryStl(s.print.base);
    expect(new DataView(stl).getUint32(80, true)).toBe(s.print.base.indices.length / 3);
  });
});

import { expect, it } from "vitest";
import * as T from "three";
import { buildRobotics } from "./roboticsParts";
it("keeps a planar shoulder cap flat while smoothing the cylindrical side", () => {
  const root = new T.Group();
  buildRobotics(root, "humanoid", "#246BCE");
  const part = root.children.find(
    (p) => p.userData.robotPartId === "left-upper-arm",
  )!;
  const mesh = part.getObjectByName("shoulder") as T.Mesh<T.BufferGeometry>;
  const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
  const p = g.getAttribute("position"),
    n = g.getAttribute("normal");
  let caps = 0,
    sides = 0;
  for (let i = 0; i < p.count; i += 3) {
    const cap =
      Math.abs(p.getX(i) - p.getX(i + 1)) < 1e-7 &&
      Math.abs(p.getX(i) - p.getX(i + 2)) < 1e-7;
    for (let j = i; j < i + 3; j++) {
      if (cap) {
        caps++;
        expect(Math.abs(n.getX(j))).toBeGreaterThan(0.99999);
      } else {
        sides++;
        expect(Math.abs(n.getX(j))).toBeLessThan(0.00001);
      }
    }
  }
  expect(caps).toBeGreaterThan(0);
  expect(sides).toBeGreaterThan(0);
  root.traverse((o) => {
    if (o instanceof T.Mesh) {
      o.geometry.dispose();
      for (const m of Array.isArray(o.material) ? o.material : [o.material])
        m.dispose();
    }
  });
  if (g !== mesh.geometry) g.dispose();
});

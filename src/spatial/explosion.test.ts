import { describe, expect, it } from "vitest";
import * as T from "three";
import { ExplosionLayout, modelBounds, normalizedExplosion } from "./explosion";

function layer(name: string, size = 1) {
  const material = new T.MeshBasicMaterial();
  material.name = name;
  return new T.Mesh(new T.BoxGeometry(size, size, size), material);
}
function fixture() {
  const root = new T.Group();
  root.position.set(3, 2, -4);
  root.rotation.set(0.3, 0.7, -0.2);
  root.scale.setScalar(2);
  root.add(layer("paint", 2), layer("metal"));
  const layout = new ExplosionLayout();
  layout.capture([root]);
  return { root, layout };
}

describe("exploded presentation", () => {
  it("clamps amounts and rejects non-finite slider values", () => {
    expect(
      [-2, 0, 0.5, 2, NaN, Infinity, -Infinity].map(normalizedExplosion),
    ).toEqual([0, 0, 0.5, 1, 0, 0, 0]);
  });
  it("separates concentric material layers deterministically and restores all transforms exactly", () => {
    const { root, layout } = fixture();
    const original = root.children.map((c) => ({
      position: c.position.toArray(),
      quaternion: c.quaternion.toArray(),
      scale: c.scale.toArray(),
    }));
    const rootPose = root.position.toArray();
    layout.apply(1, "materials");
    expect(
      root.children[0].position.distanceTo(root.children[1].position),
    ).toBeGreaterThan(0.2);
    const first = root.children.map((c) => c.position.toArray());
    layout.apply(0.2, "materials");
    layout.apply(1, "materials");
    expect(root.children.map((c) => c.position.toArray())).toEqual(first);
    expect(root.position.toArray()).toEqual(rootPose);
    layout.apply(0, "materials");
    expect(
      root.children.map((c) => ({
        position: c.position.toArray(),
        quaternion: c.quaternion.toArray(),
        scale: c.scale.toArray(),
      })),
    ).toEqual(original);
  });
  it("keeps same material meshes together through nested rotation and nonuniform scales", () => {
    const root = new T.Group();
    root.rotation.y = 0.6;
    const nested = new T.Group();
    nested.rotation.z = 1.1;
    nested.scale.set(2, 0.4, 1.5);
    const a = layer("metal"),
      b = layer("metal"),
      other = layer("paint");
    a.position.set(-1, 0, 0);
    b.position.set(1, 0, 0);
    nested.add(a);
    root.add(nested, b, other);
    root.updateMatrixWorld(true);
    const beforeA = a.getWorldPosition(new T.Vector3()),
      beforeB = b.getWorldPosition(new T.Vector3());
    const layout = new ExplosionLayout();
    layout.capture([root]);
    layout.apply(1, "materials");
    const deltaA = a.getWorldPosition(new T.Vector3()).sub(beforeA),
      deltaB = b.getWorldPosition(new T.Vector3()).sub(beforeB);
    expect(deltaA.length()).toBeGreaterThan(0);
    expect(deltaA.distanceTo(deltaB)).toBeLessThan(1e-10);
  });
  it("moves assembly roots with coverage and restores independent original poses after mode switches", () => {
    const { root, layout } = fixture();
    const other = new T.Group();
    other.position.set(-2, 4, 1);
    other.add(layer("paint"));
    const coverage = layer("coverage", 100);
    coverage.userData.noPick = true;
    root.add(coverage);
    layout.capture([root, other]);
    const bounds = modelBounds(root);
    expect(bounds.getSize(new T.Vector3()).length()).toBeLessThan(20);
    layout.apply(1, "assembly");
    expect(root.position.toArray()).not.toEqual([3, 2, -4]);
    expect(coverage.position.toArray()).toEqual([0, 0, 0]);
    expect(root.children[0].position.toArray()).toEqual([0, 0, 0]);
    layout.apply(1, "materials");
    expect(root.position.toArray()).toEqual([3, 2, -4]);
    layout.apply(0, "assembly");
    expect(other.position.toArray()).toEqual([-2, 4, 1]);
  });
  it("recaptures edited placement and newly loaded meshes after restoring", () => {
    const { root, layout } = fixture();
    layout.apply(1, "materials");
    layout.restore();
    root.position.set(8, 9, 10);
    root.clear();
    root.add(layer("rubber"), layer("glass"));
    layout.capture([root]);
    layout.apply(0.7, "materials");
    expect(root.children[0].position.length()).toBeGreaterThan(0);
    layout.apply(0, "materials");
    expect(root.position.toArray()).toEqual([8, 9, 10]);
    expect(root.children.every((c) => c.position.length() === 0)).toBe(true);
  });
  it("uses real mesh parts when all materials match without fabricating single-mesh internals", () => {
    const root = new T.Group();
    root.add(layer("paint"), layer("paint"));
    const layout = new ExplosionLayout();
    layout.capture([root]);
    layout.apply(1, "materials");
    expect(
      root.children[0].position.distanceTo(root.children[1].position),
    ).toBeGreaterThan(0);
    layout.restore();
    root.remove(root.children[1]);
    layout.capture([root]);
    layout.apply(1, "materials");
    expect(root.children).toHaveLength(1);
    expect(root.children[0].position.toArray()).toEqual([0, 0, 0]);
  });
  it("preserves manually authored matrix scale and shear while translating layers", () => {
    const root = new T.Group();
    const mesh = layer("metal");
    mesh.matrixAutoUpdate = false;
    mesh.matrix.set(2, 0.5, 0, 1, 0, 3, 0, 2, 0, 0, 4, 3, 0, 0, 0, 1);
    const original = mesh.matrix.toArray();
    root.add(mesh, layer("paint"));
    const layout = new ExplosionLayout();
    layout.capture([root]);
    layout.apply(1, "materials");
    expect(mesh.matrix.elements.slice(0, 12)).toEqual(original.slice(0, 12));
    expect(mesh.matrix.elements.slice(12, 15)).not.toEqual([1, 2, 3]);
    layout.apply(0, "materials");
    expect(mesh.matrix.toArray()).toEqual(original);
    expect(mesh.position.toArray()).toEqual([0, 0, 0]);
  });
});

it("frames and highlights rendered instances rather than their unused geometry origin", () => {
  const instances = new T.InstancedMesh(
    new T.BoxGeometry(1, 1, 1),
    new T.MeshBasicMaterial(),
    2,
  );
  instances.setMatrixAt(0, new T.Matrix4().makeTranslation(5, 0, 0));
  instances.setMatrixAt(1, new T.Matrix4().makeTranslation(9, 0, 0));
  const root = new T.Group();
  root.position.set(1, 2, 3);
  root.rotation.y = Math.PI / 2;
  root.scale.setScalar(2);
  const coverage = layer("coverage", 100);
  coverage.userData.noPick = true;
  root.add(instances, coverage);
  const bounds = modelBounds(root);
  const center = bounds.getCenter(new T.Vector3());
  expect(center.x).toBeCloseTo(1);
  expect(center.y).toBeCloseTo(2);
  expect(center.z).toBeCloseTo(-11);
  expect(
    bounds.getSize(new T.Vector3()).distanceTo(new T.Vector3(2, 2, 10)),
  ).toBeLessThan(1e-10);
  instances.geometry.dispose();
  (instances.material as T.Material).dispose();
  coverage.geometry.dispose();
  coverage.material.dispose();
});

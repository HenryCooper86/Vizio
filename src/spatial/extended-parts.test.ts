import { expect, it } from "vitest";
import {
  Box3,
  BufferGeometry,
  Material,
  Matrix3,
  Mesh,
  Raycaster,
  Vector3,
} from "three";
import { EXTENDED_ASSETS } from "../assets/extendedCatalog";
import { componentModel } from "./parts";
import { disposeObject } from "./modeling";

it("compact camera geometry keeps wearable proportions with a unit root scale", () => {
  const model = componentModel(
    "microcamera" as Parameters<typeof componentModel>[0],
    "#246BCE",
  );
  const bounds = new Box3().setFromObject(model);
  const size = bounds.getSize(new Vector3());
  expect(size.x).toBeGreaterThan(0.02);
  expect(size.x).toBeLessThan(0.06);
  expect(bounds.getCenter(new Vector3()).length()).toBeLessThan(0.00001);
  expect(model.scale.toArray()).toEqual([1, 1, 1]);
  let triangles = 0;
  model.traverse((node) => {
    const mesh = node as Mesh;
    if (!mesh.isMesh) return;
    triangles +=
      (mesh.geometry.index?.count ??
        mesh.geometry.getAttribute("position").count) / 3;
  });
  expect(triangles).toBeGreaterThan(100);
  disposeObject(model);
});

it.each(["realistic", "cad", "stylized"] as const)(
  "%s expanded models honor physical envelopes and geometry budgets",
  (style) => {
    for (const asset of EXTENDED_ASSETS) {
      const model = componentModel(asset.id, "#246BCE", style);
      const bounds = new Box3().setFromObject(model);
      const dimensions = bounds.getSize(new Vector3()).toArray();
      dimensions.forEach((actual, i) =>
        expect(actual, asset.id).toBeCloseTo(asset.modelSize[i], 6),
      );
      expect(bounds.getCenter(new Vector3()).length(), asset.id).toBeLessThan(
        0.00001,
      );
      expect(model.scale.toArray(), asset.id).toEqual([1, 1, 1]);
      let triangles = 0,
        outlines = 0;
      model.traverse((node) => {
        if (node.userData.noPick) outlines++;
        const surface = node as Mesh;
        if (!surface.isMesh) return;
        const position = surface.geometry.getAttribute("position");
        const normal = surface.geometry.getAttribute("normal");
        expect(
          Array.from(position.array).every(Number.isFinite),
          asset.id,
        ).toBe(true);
        expect(Array.from(normal.array).every(Number.isFinite), asset.id).toBe(
          true,
        );
        triangles += (surface.geometry.index?.count ?? position.count) / 3;
      });
      expect(triangles, asset.id).toBeGreaterThan(100);
      expect(triangles, asset.id).toBeLessThan(22000);
      if (style === "cad") expect(outlines, asset.id).toBeGreaterThan(0);
      disposeObject(model);
    }
  },
);

it.each(["motorcyclehelmet", "openfacehelmet"] as const)(
  "%s outer shell normals face away from the wearer",
  (id) => {
    const model = componentModel(id, "#246BCE");
    model.updateMatrixWorld(true);
    const shell = model.getObjectByName("helmet-shell") as Mesh;
    const ray = new Raycaster(
      new Vector3(1, 0.04, 0.02),
      new Vector3(-1, 0, 0),
    );
    const hits = ray.intersectObject(shell, false);
    expect(hits.length).toBeGreaterThan(0);
    const normal = hits[0]
      .face!.normal.clone()
      .applyMatrix3(new Matrix3().getNormalMatrix(shell.matrixWorld))
      .normalize();
    expect(normal.dot(ray.ray.direction)).toBeLessThan(-0.4);
    disposeObject(model);
  },
);

it("expanded CAD models dispose every unique geometry and material once", () => {
  const model = componentModel("rdks100p", "#246BCE", "cad");
  const resources = new Set<BufferGeometry | Material>();
  model.traverse((node) => {
    const surface = node as Mesh;
    if (surface.geometry) resources.add(surface.geometry);
    if (surface.material)
      (Array.isArray(surface.material)
        ? surface.material
        : [surface.material]
      ).forEach((material) => resources.add(material));
  });
  let disposed = 0;
  resources.forEach((resource) =>
    resource.addEventListener("dispose", () => disposed++),
  );
  disposeObject(model);
  expect(disposed).toBe(resources.size);
});

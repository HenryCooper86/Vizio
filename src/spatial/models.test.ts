import { it, expect } from "vitest";
import { Box3, Vector3, Raycaster, Mesh, MeshStandardMaterial } from "three";
import { ASSETS, VEHICLES } from "../assets/catalog";
import { componentModel, vehicleModel, disposeObject } from "./models";
it.each(VEHICLES)("renders nonempty finite geometry for $name", (v) => {
  const model = vehicleModel(v.id, "#CCD7E1");
  const size = new Box3().setFromObject(model).getSize(new Vector3());
  expect(
    [size.x, size.y, size.z].every((n) => Number.isFinite(n) && n > 0),
  ).toBe(true);
  disposeObject(model);
});
it.each(ASSETS)("renders nonempty finite geometry for $name", (a) => {
  const model = componentModel(a.id, "#246BCE");
  const size = new Box3().setFromObject(model).getSize(new Vector3());
  expect(
    [size.x, size.y, size.z].every((n) => Number.isFinite(n) && n > 0),
  ).toBe(true);
  disposeObject(model);
});

it.each(["realistic", "cad", "stylized"] as const)(
  "%s models stay within scene bounds and geometry budgets",
  (style) => {
    for (const asset of [...VEHICLES, ...ASSETS]) {
      const vehicle = VEHICLES.some((v) => v.id === asset.id);
      const model = vehicle
        ? vehicleModel(
            asset.id as Parameters<typeof vehicleModel>[0],
            "#246BCE",
            style,
          )
        : componentModel(
            asset.id as Parameters<typeof componentModel>[0],
            "#246BCE",
            style,
          );
      const bounds = new Box3().setFromObject(model);
      const size = bounds.getSize(new Vector3());
      expect(Math.max(size.x, size.y, size.z), asset.id).toBeLessThan(6);
      if (vehicle)
        expect(bounds.min.y, asset.id).toBeGreaterThanOrEqual(-0.015);
      let triangles = 0;
      model.traverse((node) => {
        const mesh = node as import("three").Mesh;
        if (!mesh.isMesh) return;
        const position = mesh.geometry.getAttribute("position");
        const normals = mesh.geometry.getAttribute("normal");
        expect(
          Array.from(position.array).every(Number.isFinite),
          asset.id,
        ).toBe(true);
        expect(Array.from(normals.array).every(Number.isFinite), asset.id).toBe(
          true,
        );
        triangles += (mesh.geometry.index?.count ?? position.count) / 3;
      });
      expect(triangles, asset.id).toBeLessThan(vehicle ? 65000 : 22000);
      disposeObject(model);
    }
  },
);

it("changing finish preserves existing placement bounds", () => {
  for (const vehicle of VEHICLES) {
    const models = ["realistic", "cad", "stylized"].map((style) =>
      vehicleModel(
        vehicle.id,
        "#246BCE",
        style as "realistic" | "cad" | "stylized",
      ),
    );
    const expected = new Box3().setFromObject(models[0]);
    for (const model of models.slice(1)) {
      const actual = new Box3().setFromObject(model);
      expect(actual.min.distanceTo(expected.min)).toBeLessThan(0.00001);
      expect(actual.max.distanceTo(expected.max)).toBeLessThan(0.00001);
    }
    models.forEach(disposeObject);
  }
});

it.each(["van", "truck"] as const)(
  "%s glazing stays outside the body shell",
  (asset) => {
    const model = vehicleModel(asset, "#CCD7E1");
    model.updateMatrixWorld(true);
    const rays = [
      new Raycaster(new Vector3(0, 1.9, -4), new Vector3(0, 0, 1)),
      new Raycaster(
        new Vector3(4, 1.9, asset === "van" ? -1 : -1.65),
        new Vector3(-1, 0, 0),
      ),
    ];
    for (const ray of rays) {
      const hit = ray.intersectObject(model, true)[0].object as Mesh;
      expect((hit.material as MeshStandardMaterial).color.getHexString()).toBe(
        "193543",
      );
    }
    disposeObject(model);
  },
);

it("CAD outline decoration does not capture empty-space selection", () => {
  const model = vehicleModel("car", "#246BCE", "cad");
  model.updateMatrixWorld(true);
  const ray = new Raycaster(new Vector3(1.705, 1, 8), new Vector3(0, 0, -1));
  expect(
    ray
      .intersectObject(model, true)
      .filter((hit) => !hit.object.userData.noPick),
  ).toHaveLength(0);
  disposeObject(model);
});

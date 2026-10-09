import { expect, it } from "vitest";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { cloneAuthoredModel } from "./authoredModels";
import { disposeObject } from "./modeling";

const bundles = import.meta.glob<string>("../assets/generated/*.glb", {
  query: "?url&inline",
  import: "default",
  eager: true,
});

// Bounds protect the metre scale and origins used by placement and initial framing.
it.each([
  { asset: "car", size: [2.4, 1.5, 4.4], tolerance: 0.2, ground: true },
  { asset: "suv", size: [2.5, 1.85, 4.6], tolerance: 0.2, ground: true },
  {
    asset: "motorcyclehelmet",
    size: [0.27, 0.29, 0.35],
    tolerance: 0.0001,
    ground: false,
  },
  {
    asset: "bicyclehelmet",
    size: [0.23, 0.17, 0.29],
    tolerance: 0.0001,
    ground: false,
  },
  {
    asset: "rdkx5",
    size: [0.1, 0.027, 0.08],
    tolerance: 0.0001,
    ground: false,
  },
])(
  "$asset GLB loads at its expected scale with valid material/geometry data",
  async ({ asset, size, tolerance, ground }) => {
    const encoded = bundles[`../assets/generated/${asset}.glb`].split(",")[1];
    const data = Uint8Array.from(atob(encoded), (character) =>
      character.charCodeAt(0),
    ).buffer;
    const model = (await new GLTFLoader().parseAsync(data, "")).scene;
    const bounds = new T.Box3().setFromObject(model);
    const measured = bounds.getSize(new T.Vector3()).toArray();
    for (let axis = 0; axis < 3; axis++)
      expect(Math.abs(measured[axis] - size[axis])).toBeLessThan(tolerance);
    const center = bounds.getCenter(new T.Vector3());
    expect(Math.abs(center.x)).toBeLessThan(0.0001);
    expect(Math.abs(center.z)).toBeLessThan(ground ? 0.001 : 0.0001);
    expect(Math.abs(ground ? bounds.min.y : center.y)).toBeLessThan(0.0001);
    const names = new Set<string>();
    let triangles = 0;
    model.traverse((node) => {
      const mesh = node as T.Mesh;
      if (!mesh.isMesh) return;
      const position = mesh.geometry.getAttribute("position");
      const normal = mesh.geometry.getAttribute("normal");
      expect(position.count).toBeGreaterThan(0);
      expect(Array.from(position.array).every(Number.isFinite)).toBe(true);
      expect(normal?.count).toBe(position.count);
      expect(Array.from(normal.array).every(Number.isFinite)).toBe(true);
      triangles += (mesh.geometry.index?.count ?? position.count) / 3;
      for (const material of Array.isArray(mesh.material)
        ? mesh.material
        : [mesh.material])
        names.add(material.name);
    });
    expect(triangles).toBeGreaterThan(100);
    expect(triangles).toBeLessThan(250000);
    expect(names.has("dark")).toBe(true);
    expect(names.has("metal")).toBe(true);
    expect(names.has(asset === "rdkx5" ? "pcb" : "paint")).toBe(true);
    for (const style of ["realistic", "cad", "stylized"] as const) {
      const instance = cloneAuthoredModel(model, "#ce3576", style);
      const instanceBounds = new T.Box3().setFromObject(instance);
      expect(instanceBounds.min.distanceTo(bounds.min)).toBeLessThan(0.00001);
      expect(instanceBounds.max.distanceTo(bounds.max)).toBeLessThan(0.00001);
      instance.traverse((node) => {
        const mesh = node as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>;
        if (
          mesh.isMesh &&
          !Array.isArray(mesh.material) &&
          mesh.material.name === "paint"
        )
          expect(mesh.material.color.getHexString()).toBe(
            style === "cad" ? "edf3f7" : "ce3576",
          );
      });
      disposeObject(instance);
    }
    disposeObject(model);
  },
);

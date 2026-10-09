import { describe, expect, it } from "vitest";
import * as T from "three";
import { AuthoredModelLibrary, cloneAuthoredModel } from "./authoredModels";
import { disposeObject } from "./modeling";

function fixture() {
  const scene = new T.Group();
  const paint = new T.MeshPhysicalMaterial({
    color: "#123456",
    metalness: 0.4,
    roughness: 0.2,
  });
  paint.name = "paint";
  paint.map = new T.Texture();
  const body = new T.Mesh(new T.BoxGeometry(2, 1, 4), paint);
  body.name = "body";
  const glass = new T.MeshStandardMaterial({
    color: "#193543",
    roughness: 0.1,
  });
  glass.name = "glass";
  const window = new T.Mesh(new T.BoxGeometry(1, 0.3, 1), glass);
  window.name = "window";
  window.position.y = 0.7;
  scene.add(body, window);
  return scene;
}
function body(scene: T.Group) {
  return scene.getObjectByName("body") as T.Mesh<
    T.BufferGeometry,
    T.MeshPhysicalMaterial
  >;
}

describe("authored model instances", () => {
  it("recolors only paint while isolating cached geometry, materials and textures", () => {
    const original = fixture();
    const first = cloneAuthoredModel(original, "#ff0000", "realistic");
    const second = cloneAuthoredModel(original, "#00ff00", "realistic");
    expect(body(first).material.color.getHexString()).toBe("ff0000");
    expect(body(second).material.color.getHexString()).toBe("00ff00");
    expect(body(original).material.color.getHexString()).toBe("123456");
    expect(
      (
        first.getObjectByName("window") as T.Mesh<
          T.BufferGeometry,
          T.MeshStandardMaterial
        >
      ).material.color.getHexString(),
    ).toBe("193543");
    expect(body(first).geometry).not.toBe(body(second).geometry);
    expect(body(first).material).not.toBe(body(second).material);
    expect(body(first).material.map).not.toBe(body(second).material.map);
    let originalDisposed = false,
      secondDisposed = false,
      firstTextureDisposed = false;
    body(original).geometry.addEventListener("dispose", () => {
      originalDisposed = true;
    });
    body(second).material.addEventListener("dispose", () => {
      secondDisposed = true;
    });
    body(first).material.map!.addEventListener("dispose", () => {
      firstTextureDisposed = true;
    });
    disposeObject(first);
    expect(originalDisposed).toBe(false);
    expect(secondDisposed).toBe(false);
    expect(firstTextureDisposed).toBe(true);
    disposeObject(second);
    disposeObject(original);
  });

  it("provides pale CAD surfaces with outlines that cannot intercept picking", () => {
    const original = fixture();
    const cad = cloneAuthoredModel(original, "#ff0000", "cad");
    expect(body(cad).material.color.getHexString()).toBe("edf3f7");
    const edges: T.LineSegments[] = [];
    cad.traverse((node) => {
      if ((node as T.LineSegments).isLineSegments)
        edges.push(node as T.LineSegments);
    });
    expect(edges.length).toBeGreaterThan(0);
    expect(edges.every((edge) => edge.userData.noPick)).toBe(true);
    const hits: T.Intersection[] = [];
    for (const edge of edges) edge.raycast(new T.Raycaster(), hits);
    expect(hits).toHaveLength(0);
    expect(new T.Box3().setFromObject(cad)).toEqual(
      new T.Box3().setFromObject(original),
    );
    disposeObject(cad);
    disposeObject(original);
  });

  it("renders stylized paint as matte while retaining item color", () => {
    const original = fixture();
    const model = cloneAuthoredModel(original, "#ff0000", "stylized");
    expect(body(model).material.color.getHexString()).toBe("ff0000");
    expect(body(model).material.metalness).toBe(0);
    expect(body(model).material.roughness).toBeGreaterThanOrEqual(0.65);
    expect(body(model).material.clearcoat).toBe(0);
    disposeObject(model);
    disposeObject(original);
  });
});

describe("authored model loading", () => {
  it("loads on demand once and returns independently disposable instances", async () => {
    let requests = 0;
    const original = fixture();
    const library = new AuthoredModelLibrary(
      { car: "/car.glb" },
      async (url) => {
        expect(url).toBe("/car.glb");
        requests++;
        return original;
      },
    );
    expect(requests).toBe(0);
    const [first, second] = await Promise.all([
      library.load("car", "#ff0000", "realistic"),
      library.load("car", "#00ff00", "realistic"),
    ]);
    expect(requests).toBe(1);
    expect(first).not.toBe(second);
    disposeObject(first!);
    expect(body(second!).material.color.getHexString()).toBe("00ff00");
    disposeObject(second!);
    library.dispose();
  });

  it("ignores an obsolete request without affecting the latest request", async () => {
    let resolve!: (model: T.Group) => void;
    const library = new AuthoredModelLibrary(
      { car: "/car.glb" },
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    );
    let current = true;
    const obsolete = library.load("car", "#ff0000", "realistic", () => current);
    const latest = library.load("car", "#00ff00", "realistic");
    current = false;
    resolve(fixture());
    expect(await obsolete).toBeNull();
    const result = await latest;
    expect(body(result!).material.color.getHexString()).toBe("00ff00");
    disposeObject(result!);
    library.dispose();
  });

  it("disposes a model that finishes loading after its stage closes", async () => {
    let resolve!: (model: T.Group) => void;
    const original = fixture();
    let disposals = 0;
    body(original).geometry.addEventListener("dispose", () => {
      disposals++;
    });
    const library = new AuthoredModelLibrary(
      { car: "/car.glb" },
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    );
    const pending = library.load("car", "#ff0000", "realistic");
    library.dispose();
    resolve(original);
    expect(await pending).toBeNull();
    expect(disposals).toBe(1);
    expect(await library.load("car", "#ff0000", "realistic")).toBeNull();
  });

  it("keeps the procedural fallback for unavailable and failed assets", async () => {
    const library = new AuthoredModelLibrary({ car: "/car.glb" }, async () => {
      throw Error("missing");
    });
    expect(await library.load("truck", "#ff0000", "realistic")).toBeNull();
    expect(await library.load("car", "#ff0000", "realistic")).toBeNull();
    library.dispose();
  });
});

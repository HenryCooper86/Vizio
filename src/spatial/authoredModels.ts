import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { disposeObject, type Finish, type RenderStyle } from "./modeling";

// Vite emits local hashed URLs; model bytes are requested only when an item uses them.
const bundled = import.meta.glob<string>("../assets/generated/*.glb", {
  query: "?url",
  import: "default",
  eager: true,
});
const urls = Object.fromEntries(
  Object.entries(bundled).map(([path, url]) => [
    path
      .split("/")
      .pop()!
      .replace(/\.glb$/, ""),
    url,
  ]),
);
const cadColors: Record<Finish, string> = {
  paint: "#edf3f7",
  glass: "#b5c8d7",
  rubber: "#8194a3",
  dark: "#637d90",
  metal: "#cddbe5",
  lamp: "#edf3f7",
};
function finishOf(material: T.Material): Finish | undefined {
  const tag =
    material.userData.finish ?? material.name.toLowerCase().split(/[._ -]/)[0];
  return Object.hasOwn(cadColors, tag) ? (tag as Finish) : undefined;
}

/** Each returned instance owns every geometry, material and texture it disposes. */
export function cloneAuthoredModel(
  source: T.Group,
  color: string,
  style: RenderStyle,
) {
  const instance = source.clone(true);
  instance.userData.style = style;
  const geometries = new Map<T.BufferGeometry, T.BufferGeometry>();
  const materials = new Map<T.Material, T.Material>();
  const textures = new Map<T.Texture, T.Texture>();
  function materialFor(original: T.Material) {
    const cached = materials.get(original);
    if (cached) return cached;
    const finish = finishOf(original);
    let result: T.Material;
    if (style === "cad") {
      result = new T.MeshBasicMaterial({
        color: cadColors[finish ?? "paint"],
        side: T.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
      });
    } else {
      result = original.clone();
      const physical = result as T.MeshPhysicalMaterial;
      if (finish === "paint" && physical.color) physical.color.set(color);
      if (style === "stylized") {
        physical.metalness = 0;
        physical.roughness = Math.max(physical.roughness ?? 0, 0.75);
        if (physical.isMeshPhysicalMaterial) physical.clearcoat = 0;
      }
      for (const [key, value] of Object.entries(result)) {
        if (value instanceof T.Texture) {
          let texture = textures.get(value);
          if (!texture) {
            texture = value.clone();
            textures.set(value, texture);
          }
          (result as unknown as Record<string, unknown>)[key] = texture;
        }
      }
    }
    result.name = original.name;
    if (finish) result.userData.finish = finish;
    materials.set(original, result);
    return result;
  }
  const meshes: T.Mesh[] = [];
  instance.traverse((node) => {
    const mesh = node as T.Mesh;
    if (!mesh.isMesh) return;
    let geometry = geometries.get(mesh.geometry);
    if (!geometry) {
      geometry = mesh.geometry.clone();
      geometries.set(mesh.geometry, geometry);
    }
    mesh.geometry = geometry;
    mesh.material = Array.isArray(mesh.material)
      ? mesh.material.map(materialFor)
      : materialFor(mesh.material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    meshes.push(mesh);
  });
  if (style === "cad") {
    const ink = new T.LineBasicMaterial({
      color: "#536c80",
      transparent: true,
      opacity: 0.65,
    });
    for (const mesh of meshes) {
      const outline = new T.LineSegments(
        new T.EdgesGeometry(mesh.geometry, 28),
        ink,
      );
      outline.userData.noPick = true;
      outline.raycast = () => {};
      mesh.add(outline);
    }
    if (!meshes.length) ink.dispose();
  }
  return instance;
}

/** Stage-owned cache; source resources never escape into a displayed instance. */
export class AuthoredModelLibrary {
  private pending = new Map<string, Promise<T.Group | null>>();
  private sources = new Set<T.Group>();
  private disposed = false;
  constructor(
    private assetUrls: Record<string, string> = urls,
    private fetchModel: (url: string) => Promise<T.Group> = async (url) =>
      (await new GLTFLoader().loadAsync(url)).scene,
  ) {}
  has(asset: string) {
    return Boolean(this.assetUrls[asset]);
  }
  async load(
    asset: string,
    color: string,
    style: RenderStyle,
    isCurrent = () => true,
  ): Promise<T.Group | null> {
    const url = this.assetUrls[asset];
    if (!url || this.disposed) return null;
    let pending = this.pending.get(asset);
    if (!pending) {
      pending = this.fetchModel(url)
        .then((source) => {
          if (this.disposed) {
            disposeObject(source);
            return null;
          }
          this.sources.add(source);
          return source;
        })
        .catch(() => null);
      this.pending.set(asset, pending);
    }
    const source = await pending;
    return source && !this.disposed && isCurrent()
      ? cloneAuthoredModel(source, color, style)
      : null;
  }
  dispose() {
    this.disposed = true;
    this.sources.forEach(disposeObject);
    this.sources.clear();
    this.pending.clear();
  }
}

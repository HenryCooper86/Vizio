import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
export type RenderStyle = "realistic" | "cad" | "stylized";
export type Finish = "paint" | "glass" | "rubber" | "metal" | "dark" | "lamp";
export const C = {
  rubber: "#20252c",
  dark: "#303c49",
  glass: "#193543",
  metal: "#aebbc7",
  lamp: "#e5f5ff",
  red: "#a82332",
  orange: "#eb7836",
};
export function group(style: RenderStyle) {
  const g = new T.Group();
  g.userData.style = style;
  g.userData.materials = new Map<string, T.Material>();
  return g;
}
function mat(g: T.Group, color: string, finish: Finish) {
  const style: RenderStyle = g.userData.style ?? "realistic";
  const key = `${color}-${finish}`;
  const cache = g.userData.materials as Map<string, T.Material>;
  if (cache.has(key)) return cache.get(key)!;
  const cad = style === "cad",
    stylized = style === "stylized";
  if (cad) {
    const m = new T.MeshBasicMaterial({
      color:
        finish === "glass"
          ? "#b5c8d7"
          : finish === "rubber"
            ? "#8194a3"
            : finish === "dark"
              ? "#637d90"
              : finish === "metal"
                ? "#cddbe5"
                : "#edf3f7",
      side: T.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
    cache.set(key, m);
    m.userData.finish = finish;
    return m;
  }
  const m = new T.MeshPhysicalMaterial({
    color: cad
      ? finish === "glass"
        ? "#657d90"
        : finish === "rubber" || finish === "dark"
          ? "#60707c"
          : "#d8e2e9"
      : color,
    metalness:
      cad || stylized
        ? 0
        : finish === "metal"
          ? 0.8
          : finish === "paint"
            ? 0.38
            : finish === "glass"
              ? 0.28
              : 0.04,
    roughness: cad
      ? 0.85
      : stylized
        ? 0.65
        : finish === "glass"
          ? 0.13
          : finish === "rubber"
            ? 0.86
            : finish === "metal"
              ? 0.27
              : 0.3,
    clearcoat:
      !cad && !stylized && (finish === "paint" || finish === "glass")
        ? 0.85
        : 0,
    clearcoatRoughness: 0.18,
    emissive: finish === "lamp" && !cad ? color : "#000000",
    emissiveIntensity: 0.16,
    side: T.DoubleSide,
  });
  cache.set(key, m);
  m.userData.finish = finish;
  return m;
}
export function mesh(
  g: T.Group,
  geometry: T.BufferGeometry,
  color: string,
  x = 0,
  y = 0,
  z = 0,
  finish: Finish = "paint",
) {
  const m = new T.Mesh(geometry, mat(g, color, finish));
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  g.add(m);
  return m;
}
export function box(
  g: T.Group,
  w: number,
  h: number,
  d: number,
  color: string,
  x = 0,
  y = 0,
  z = 0,
  finish: Finish = "paint",
  radius = 0.04,
) {
  return mesh(
    g,
    new RoundedBoxGeometry(w, h, d, 2, Math.min(radius, w / 3, h / 3, d / 3)),
    color,
    x,
    y,
    z,
    finish,
  );
}
export function sphere(
  g: T.Group,
  r: number,
  color: string,
  x = 0,
  y = 0,
  z = 0,
  finish: Finish = "paint",
) {
  return mesh(g, new T.SphereGeometry(r, 32, 16), color, x, y, z, finish);
}
export function cyl(
  g: T.Group,
  r: number,
  h: number,
  color: string,
  x = 0,
  y = 0,
  z = 0,
  finish: Finish = "metal",
  rt = r,
) {
  return mesh(g, new T.CylinderGeometry(rt, r, h, 32), color, x, y, z, finish);
}
export function torus(
  g: T.Group,
  r: number,
  t: number,
  color: string,
  x = 0,
  y = 0,
  z = 0,
  finish: Finish = "metal",
) {
  return mesh(g, new T.TorusGeometry(r, t, 10, 40), color, x, y, z, finish);
}
export function beam(
  g: T.Group,
  a: number[],
  b: number[],
  r: number,
  color: string,
  finish: Finish = "metal",
) {
  const start = new T.Vector3(...a),
    end = new T.Vector3(...b),
    m = cyl(g, r, start.distanceTo(end), color, 0, 0, 0, finish);
  m.position.copy(start).add(end).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(
    new T.Vector3(0, 1, 0),
    end.sub(start).normalize(),
  );
  return m;
}
export function panel(
  g: T.Group,
  points: number[][],
  color: string,
  finish: Finish = "paint",
) {
  const data = points.flat(),
    indices: number[] = [];
  for (let i = 1; i < points.length - 1; i++) indices.push(0, i, i + 1);
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(data, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return mesh(g, geo, color, 0, 0, 0, finish);
}
export function line(
  g: T.Group,
  points: number[][],
  color = "#465464",
  r = 0.006,
) {
  for (let i = 1; i < points.length; i++)
    beam(g, points[i - 1], points[i], r, color, "dark");
}
export function wheel(
  g: T.Group,
  x: number,
  y: number,
  z: number,
  r = 0.36,
  width = 0.23,
) {
  // Wheels rotate around X; rounded tires expose the recessed brake and alloy rim.
  const tire = torus(g, r * 0.78, r * 0.22, C.rubber, x, y, z, "rubber");
  tire.rotation.y = Math.PI / 2;
  tire.scale.z = width / (r * 0.44);
  const barrel = cyl(g, r * 0.59, width * 0.88, C.dark, x, y, z, "dark");
  barrel.rotation.z = Math.PI / 2;
  for (const s of [-1, 1]) {
    const face = x + s * width * 0.48;
    const rim = torus(g, r * 0.59, 0.013, C.metal, face, y, z);
    rim.rotation.y = Math.PI / 2;
    const brake = cyl(
      g,
      r * 0.47,
      0.012,
      "#6f7881",
      x + s * width * 0.27,
      y,
      z,
    );
    brake.rotation.z = Math.PI / 2;
    for (let n = 0; n < 5; n++) {
      const a = (n * Math.PI * 2) / 5;
      beam(
        g,
        [face, y + Math.sin(a) * r * 0.13, z + Math.cos(a) * r * 0.13],
        [
          face,
          y + Math.sin(a + 0.16) * r * 0.56,
          z + Math.cos(a + 0.16) * r * 0.56,
        ],
        r * 0.045,
        "#d7dde4",
      );
    }
    const hub = cyl(g, r * 0.16, 0.018, C.metal, face, y, z);
    hub.rotation.z = Math.PI / 2;
  }
}
export function finishModel(g: T.Group, minimumOutlineRadius = 0.12) {
  if (g.userData.style === "cad") {
    const meshes: T.Mesh[] = [];
    g.traverse((o) => {
      if ((o as T.Mesh).isMesh) meshes.push(o as T.Mesh);
    });
    const ink = new T.LineBasicMaterial({
      color: "#536c80",
      transparent: true,
      opacity: 0.65,
    });
    for (const m of meshes) {
      m.geometry.computeBoundingSphere();
      if ((m.geometry.boundingSphere?.radius ?? 0) < minimumOutlineRadius) continue;
      const edges = new T.LineSegments(
        new T.EdgesGeometry(m.geometry, 28),
        ink,
      );
      // Outlines are visual aids; their generous line hit threshold must not steal picks.
      edges.userData.noPick = true;
      edges.raycast = () => {};
      m.add(edges);
    }
  }
  return g;
}
export function disposeObject(object: T.Object3D) {
  const geometries = new Set<T.BufferGeometry>(),
    materials = new Set<T.Material>(),
    textures = new Set<T.Texture>();
  object.traverse((node) => {
    const m = node as T.Mesh;
    if (m.geometry) geometries.add(m.geometry);
    if (m.material)
      (Array.isArray(m.material) ? m.material : [m.material]).forEach((a) =>
        materials.add(a),
      );
  });
  geometries.forEach((g) => g.dispose());
  materials.forEach((m) => {
    for (const value of Object.values(m))
      if (value instanceof T.Texture) textures.add(value);
    m.dispose();
  });
  textures.forEach((texture) => texture.dispose());
}

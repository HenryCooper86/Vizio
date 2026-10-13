import {
  add,
  fromTo,
  identityFrame,
  scale,
  subtract,
  transformPoint,
} from "./math";
import type { RobotSolid, Vec3 } from "./types";
type Finish = RobotSolid["finish"];
export function block(
  id: string,
  size: Vec3,
  position: Vec3 = [0, 0, 0],
  finish: Finish = "shell",
): RobotSolid {
  return {
    id,
    shape: { kind: "box", size },
    frame: { ...identityFrame(), position },
    finish,
  };
}
export function cylinder(
  id: string,
  radius: number,
  length: number,
  position: Vec3 = [0, 0, 0],
  finish: Finish = "metal",
  axis: Vec3 = [0, 1, 0],
): RobotSolid {
  return {
    id,
    shape: { kind: "cylinder", radius, length, segments: 24 },
    smooth: true,
    frame: { position, rotation: fromTo([0, 1, 0], axis) },
    finish,
  };
}
export function beam(
  id: string,
  a: Vec3,
  b: Vec3,
  radius: number,
  finish: Finish = "shell",
): RobotSolid {
  return cylinder(
    id,
    radius,
    Math.hypot(...subtract(b, a)),
    scale(add(a, b), 0.5),
    finish,
    subtract(b, a),
  );
}
const cached = new WeakMap<RobotSolid, readonly (readonly Vec3[])[]>();
export function solidFaces(solid: RobotSolid): readonly (readonly Vec3[])[] {
  const existing = cached.get(solid);
  if (existing) return existing;
  const s = solid.shape;
  let faces: Vec3[][] = [];
  if (s.kind === "polyhedron") faces = s.faces.map((f) => [...f]);
  else if (s.kind === "box") {
    const [x, y, z] = s.size.map((n) => n / 2);
    const v: Vec3[] = [
      [-x, -y, -z],
      [x, -y, -z],
      [x, y, -z],
      [-x, y, -z],
      [-x, -y, z],
      [x, -y, z],
      [x, y, z],
      [-x, y, z],
    ];
    faces = [
      [0, 3, 2, 1],
      [4, 5, 6, 7],
      [0, 4, 7, 3],
      [1, 2, 6, 5],
      [3, 7, 6, 2],
      [0, 1, 5, 4],
    ].map((ids) => ids.map((i) => v[i]));
  } else {
    const n = Math.max(6, Math.min(24, s.segments)),
      bottom: Vec3[] = [],
      top: Vec3[] = [];
    for (let i = 0; i < n; i++) {
      const a = (i * 2 * Math.PI) / n;
      bottom.push([
        Math.cos(a) * s.radius,
        -s.length / 2,
        Math.sin(a) * s.radius,
      ]);
      top.push([Math.cos(a) * s.radius, s.length / 2, Math.sin(a) * s.radius]);
    }
    faces.push(bottom, [...top].reverse());
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      faces.push([bottom[i], top[i], top[j], bottom[j]]);
    }
  }
  const result = faces.map((face) =>
    face.map((p) => transformPoint(solid.frame, p)),
  );
  cached.set(solid, result);
  return result;
}

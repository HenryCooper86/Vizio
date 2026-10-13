import * as T from "three";
import { cross, dot, normalize, subtract } from "../robotics/math";
import type { Vec3 } from "../robotics/types";
import { group, mesh, type Finish } from "./modeling";
import { robotAssembly } from "../robotics/registry";
import { evaluateRobot } from "../robotics/kinematics";
import { solidFaces } from "../robotics/primitives";
import type { RobotAssembly, RobotArticulation } from "../robotics/types";
export function buildRobotics(g: T.Group, asset: string, color: string) {
  const rig = robotAssembly(asset);
  if (!rig) return;
  const groups = new Map<string, T.Group>();
  g.userData.robotPartGroups = groups;
  const palette = {
    shell: "#DCE6EC",
    accent: color,
    metal: "#91A8B8",
    dark: "#263A49",
    glass: "#376A82",
    rubber: "#24313B",
  };
  for (const p of rig.parts) {
    const link = group(g.userData.style);
    link.name = p.label;
    link.userData.robotPartId = p.id;
    groups.set(p.id, link);
    g.add(link);
    for (const s of p.solids) {
      const positions: number[] = [],
        normals: number[] = [];
      const faces = solidFaces(s);
      const faceNormals = faces.map((face) =>
        normalize(
          cross(subtract(face[1], face[0]), subtract(face[2], face[0])),
        ),
      );
      const atVertex = new Map<string, Vec3[]>();
      const key = (v: Vec3) => v.map((n) => Math.round(n * 1e7)).join(",");
      if (s.smooth)
        faces.forEach((face, index) => {
          for (const v of face) {
            const k = key(v),
              list = atVertex.get(k) ?? [];
            list.push(faceNormals[index]);
            atVertex.set(k, list);
          }
        });
      faces.forEach((face, index) => {
        // Average authored face normals, not triangulation fans, and retain hard rims.
        const perVertex = face.map((v) => {
          const normal = faceNormals[index];
          if (!s.smooth) return normal;
          const neighbors = atVertex
            .get(key(v))!
            .filter((n) => dot(n, normal) > 0.5);
          return normalize(
            neighbors.reduce(
              (sum, n) => [sum[0] + n[0], sum[1] + n[1], sum[2] + n[2]] as Vec3,
              [0, 0, 0] as Vec3,
            ),
          );
        });
        for (let n = 1; n < face.length - 1; n++)
          for (const i of [0, n, n + 1]) {
            positions.push(...face[i]);
            normals.push(...perVertex[i]);
          }
      });
      const geometry = new T.BufferGeometry();
      geometry.setAttribute(
        "position",
        new T.Float32BufferAttribute(positions, 3),
      );
      geometry.setAttribute("normal", new T.Float32BufferAttribute(normals, 3));
      const m = mesh(
        link,
        geometry,
        palette[s.finish],
        0,
        0,
        0,
        (s.finish === "shell" || s.finish === "accent"
          ? "paint"
          : s.finish) as Finish,
      );
      m.name = s.id;
      m.userData.robotPartId = p.id;
    }
  }
  applyRobotPose(g, rig);
}
export function applyRobotPose(
  root: T.Group,
  rig: RobotAssembly,
  state?: RobotArticulation,
) {
  let groups: Map<string, T.Group> | undefined;
  root.traverse((o) => {
    if (o.userData.robotPartGroups) groups = o.userData.robotPartGroups;
  });
  if (!groups) return;
  const evaluated = evaluateRobot(rig, state);
  for (const [id, frame] of evaluated.frames) {
    const g = groups.get(id);
    if (g) {
      g.position.fromArray(frame.position);
      g.quaternion.fromArray(frame.rotation);
    }
  }
}
export function robotPartObject(
  root: T.Object3D,
  partId: string,
): T.Object3D | undefined {
  let result: T.Object3D | undefined;
  root.traverse((o) => {
    if (o.type === "Group" && o.userData.robotPartId === partId) result = o;
  });
  return result;
}

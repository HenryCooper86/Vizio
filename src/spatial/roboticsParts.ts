import * as T from "three";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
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
      const positions: number[] = [];
      for (const face of solidFaces(s))
        for (let n = 1; n < face.length - 1; n++)
          positions.push(...face[0], ...face[n], ...face[n + 1]);
      let geometry = new T.BufferGeometry();
      geometry.setAttribute(
        "position",
        new T.Float32BufferAttribute(positions, 3),
      );
      if (s.smooth) {
        const original = geometry;
        geometry = mergeVertices(original, 1e-6);
        original.dispose();
      }
      geometry.computeVertexNormals();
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

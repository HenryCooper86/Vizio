import type { Item, Pose3D, Project } from "../model/types";
import { center } from "../editor/geometry";
export function poseFor(item: Item, project: Project): Pose3D {
  if (item.pose3d) return item.pose3d;
  const origin = project.vehicle ? center(project.vehicle) : { x: 540, y: 375 };
  const p = center(item);
  return {
    x: item.kind === "vehicle" ? 0 : (p.x - origin.x) / 100,
    y:
      item.kind === "vehicle"
        ? 0
        : item.kind === "component" && item.asset === "lidar"
          ? 1.65
          : 1.05,
    z: item.kind === "vehicle" ? 0 : (p.y - origin.y) / 100,
    rx: 0,
    ry: -item.rotation,
    rz: 0,
    scale: 1,
  };
}
export function initializeSpatial(project: Project): Project {
  return {
    ...project,
    vehicle: project.vehicle
      ? { ...project.vehicle, pose3d: poseFor(project.vehicle, project) }
      : null,
    items: project.items.map((i) =>
      i.kind === "note" ? i : { ...i, pose3d: poseFor(i, project) },
    ),
  };
}

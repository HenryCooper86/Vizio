import type { Project, ComponentItem, VehicleItem } from "./types";
import { robotAssembly } from "../robotics/registry";

/** Keep authored timing when hardware is removed, but never retain dangling paths. */
export function pruneMotionReferences(project: Project): Project {
  if (!project.motion) return project;
  const spatial = new Map<string, ComponentItem | VehicleItem>([
    ...(project.vehicle
      ? [[project.vehicle.id, project.vehicle] as const]
      : []),
    ...project.items
      .filter((item) => item.kind === "component")
      .map((item) => [item.id, item] as const),
  ]);
  let changed = false;
  const scenarios = project.motion.scenarios.map((scenario) => ({
    ...scenario,
    keyframes: scenario.keyframes.map((frame) => {
      const poses = Object.entries(frame.poses).filter(([id]) => {
        const item = spatial.get(id);
        return item && !(item.kind === "component" && item.mount);
      });
      const joints = Object.entries(frame.joints).filter(([id]) => {
        const item = spatial.get(id);
        return item?.kind === "component" && robotAssembly(item.asset);
      });
      if (
        poses.length === Object.keys(frame.poses).length &&
        joints.length === Object.keys(frame.joints).length
      )
        return frame;
      changed = true;
      return {
        ...frame,
        poses: Object.fromEntries(poses),
        joints: Object.fromEntries(joints),
      };
    }),
  }));
  return changed ? { ...project, motion: { scenarios } } : project;
}

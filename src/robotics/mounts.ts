import { roboticsMounts } from "../assets/roboticsMounts";
import type { RobotArticulation, Frame, Quat } from "./types";
import {
  composeFrame,
  inverseFrame,
  eulerFrame,
  rotateVector,
  dot,
  quatMultiply,
} from "./math";
import { robotAssembly } from "./registry";
import { evaluateRobot } from "./kinematics";
import { projectRobotPoint } from "./projection";
const legacy = roboticsMounts([], []);
const owners: Record<string, Record<string, string>> = {
  humanoid: {
    head: "head",
    chest: "torso",
    back: "torso",
    "left-wrist": "left-hand",
    "right-wrist": "right-hand",
    shoulder: "left-upper-arm",
  },
  robotdog: {
    front: "head",
    deck: "body",
    rear: "body",
    hip: "rear-right-upper",
  },
  deliveryrobot: {
    mast: "mast",
    front: "chassis",
    cargo: "cargo",
    rear: "chassis",
  },
  trackedrover: { front: "chassis", deck: "chassis", rear: "chassis" },
  robotarm: { tool: "tool", "wrist-camera": "wrist", base: "base" },
  jointactuator: { shaft: "shaft" },
  forcetorquesensor: { tool: "flange" },
};
export function robotMountFrame(
  asset: string,
  mountId: string,
  state?: RobotArticulation,
): Frame | undefined {
  const rig = robotAssembly(asset),
    owner = owners[asset]?.[mountId],
    mount = legacy[asset]?.find((m) => m.id === mountId);
  if (!rig || !owner || !mount) return;
  const p = mount.pose,
    frame = eulerFrame([p.x, p.y, p.z], p.rx, p.ry, p.rz);
  if (!state) return frame;
  const neutral = evaluateRobot(rig).frames.get(owner)!,
    posed = evaluateRobot(rig, state).frames.get(owner)!;
  return composeFrame(posed, composeFrame(inverseFrame(neutral), frame));
}
export function robotMountRotation(
  asset: string,
  mountId: string,
  state?: RobotArticulation,
): Quat | undefined {
  const neutral = robotMountFrame(asset, mountId),
    posed = robotMountFrame(asset, mountId, state);
  return neutral && posed
    ? quatMultiply(posed.rotation, inverseFrame(neutral).rotation)
    : undefined;
}
export function robotMountDelta2d(
  asset: string,
  mountId: string,
  state?: RobotArticulation,
): { dx: number; dy: number; rotation: number } | undefined {
  const rig = robotAssembly(asset),
    a = robotMountFrame(asset, mountId),
    b = robotMountFrame(asset, mountId, state);
  if (!rig || !a || !b) return;
  if (!state) return { dx: 0, dy: 0, rotation: 0 };
  const ap = projectRobotPoint(rig, a.position),
    bp = projectRobotPoint(rig, b.position),
    q = robotMountRotation(asset, mountId, state)!;
  const right = rotateVector(q, rig.view.right),
    x = dot(right, rig.view.right),
    y = -dot(right, rig.view.up);
  // A foreshortened direction has no reliable screen angle.
  const rotation =
    Math.hypot(x, y) < 1e-6 ? 0 : (Math.atan2(y, x) * 180) / Math.PI;
  return { dx: bp[0] - ap[0], dy: bp[1] - ap[1], rotation };
}

// A robot's joint names for the 3D view's readout and for the examples' servos
// (R172): pure text, so an example can name its servos without the view.

import type { Sim3dMessages } from "../i18n/sim3d";
import { ROBOTS, type RobotId } from "./arm";

/** A joint's name in the readout: the arms share the six SO-ARM100 roles, the Comau has numbered axes. */
export function jointLabel(robot: RobotId, i: number, m: Sim3dMessages): string {
  if (robot === "comau-n220" || robot === "comau-s18") return m.axis(i + 1);
  if (robot === "franka-fr3") return m.jointN(i + 1);
  if (robot === "fanuc-crx5ia" || robot === "fanuc-crx20ial") return `J${i + 1}`;
  // The SimReady robots of R172: named from the joint's own name in its package.
  const name = ROBOTS[robot].joints[i]?.name ?? "";
  const dog = /^(fl|fr|hl|hr)_(hipx|hipy|knee|wheel)/i.exec(name);
  if (dog) return m.dogJoint(dog[1].toUpperCase() as "FL" | "FR" | "HL" | "HR", dog[2].toLowerCase() as "hipx" | "hipy" | "knee" | "wheel");
  const duo = /^(left|right)_fr3v2_1_joint(\d)/.exec(name);
  if (duo) return m.sideJoint(duo[1] as "left" | "right", Number(duo[2]));
  const g2 = /^idx\d+_(body|head|arm_l|arm_r|gripper_l|gripper_r)_(?:inner_)?joint(\d)/.exec(name);
  if (g2) return m.g2Joint(g2[1] as "body" | "head" | "arm_l" | "arm_r" | "gripper_l" | "gripper_r", Number(g2[2]));
  if (robot === "fanuc-crx10ia") return `J${i + 1}`; // FANUC's own names for its axes, the same in both languages
  if (robot === "asimov-1") return m.asimovJoints[i];
  if (robot === "unitree-go2") return m.go2Joints[i];
  return m.joints[i];
}

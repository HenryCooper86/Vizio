// Which arm the 3D view can show, and where its joints should be: a pure
// mapping from the design and the console's visuals (no DOM, no wasm).
//
// The arm is MuJoCo Menagerie's SO-ARM100 (model/so_arm100.xml), built from
// six STS3215 bus servos. Bus IDs 1 to 6 are its joints in the LeRobot
// convention for the SO-100 (shoulder pan, shoulder lift, elbow flex, wrist
// flex, wrist roll, gripper), which the MJCF names Rotation, Pitch, Elbow,
// Wrist_Pitch, Wrist_Roll and Jaw, its six position actuators in that order.
//
// A servo position maps to a joint angle like this (ruling R153):
//
//   angle = middle of the joint's MJCF range + (steps − 2048) × 2π / 4096,
//   clamped to the MJCF range
//
// 4096 steps a turn and 2048 the middle are the STS3215's own (sts3215.ts:
// "goal position, 0-4095 (4096 steps = 360°)"; writing 128 to the torque
// switch makes the present position 2048). Which joint angle the servo's
// middle stands for is a calibration choice. LeRobot (huggingface/lerobot,
// main at e581c1d) gives the SO-100 its IDs in `so_follower.py`
// ("shoulder_pan": Motor(1, "sts3215", …) through "gripper": Motor(6, …)) and
// calibrates it with `record_calibration` (`motors_bus.py`): "the user then
// holds the joints in the middle of their range of motion, which becomes a
// half turn of each motor" ((4096 − 1) // 2 = 2047 there; Vizio's middle is
// 2048, 0.09° apart, which is ignored). So the servo's middle is the middle
// of the joint's travel. The MJCF's own
// zero is not that for three joints: Pitch (−3.32…0.174), Elbow (−0.174…3.14)
// and Jaw (−0.174…1.75) have their zero near one end, and a servo middle
// there would leave half the servo's travel clamped. So the offset is the
// middle of each MJCF range, derived from the model; for the three joints
// whose range is symmetric (Rotation, Wrist_Pitch, Wrist_Roll) that is the
// MJCF zero itself. More steps turn the joint the positive way about its MJCF
// axis; that direction is a choice, not checked against a built arm.
//
// The ranges below are the MJCF's (`range` on each joint class, inherited by
// the actuators' `ctrlrange` through `inheritrange="1"`); arm.test.ts reads
// the shipped XML and holds these to it.

import type { Design } from "../design/types";
import type { SimVisual } from "../sim/types";

export const SERVO_TYPE = "sts3215";
/** Steps in one turn of an STS3215, and its middle position. */
export const STEPS = 4096;
export const MID_STEPS = 2048;

export type JointId = 1 | 2 | 3 | 4 | 5 | 6;
export type ArmJoint = {
  /** The bus ID that drives this joint. */
  id: JointId;
  /** The joint's and its actuator's name in the MJCF. */
  name: string;
  /** The joint's range in the MJCF, radians. */
  range: readonly [number, number];
};

export const ARM_JOINTS: readonly ArmJoint[] = [
  { id: 1, name: "Rotation", range: [-1.92, 1.92] }, // shoulder pan
  { id: 2, name: "Pitch", range: [-3.32, 0.174] }, // shoulder lift
  { id: 3, name: "Elbow", range: [-0.174, 3.14] }, // elbow flex
  { id: 4, name: "Wrist_Pitch", range: [-1.66, 1.66] }, // wrist flex
  { id: 5, name: "Wrist_Roll", range: [-2.79, 2.79] }, // wrist roll
  { id: 6, name: "Jaw", range: [-0.174, 1.75] }, // gripper
];
export const JOINT_IDS: readonly JointId[] = ARM_JOINTS.map((j) => j.id);

const isJointId = (n: number): n is JointId => Number.isInteger(n) && n >= 1 && n <= 6;

/** The joint angle the servo's middle (2048) stands for: the middle of the MJCF range. */
export const jointMiddle = (j: ArmJoint): number => (j.range[0] + j.range[1]) / 2;

/** A servo position in steps (0..4095) as the joint's angle in radians, clamped to its range. */
export function stepsToJoint(steps: number, j: ArmJoint): number {
  const rad = jointMiddle(j) + ((steps - MID_STEPS) * 2 * Math.PI) / STEPS;
  return Math.min(j.range[1], Math.max(j.range[0], rad));
}

/** The console's horn angle (degrees, 0–360: steps × 360 / 4096) as the joint's angle in radians. */
export const degreesToJoint = (deg: number, j: ArmJoint): number => stepsToJoint((deg * STEPS) / 360, j);

export type Arm =
  /** No STS3215 with a bus ID from 1 to 6: nothing to show. */
  | { kind: "none"; servos: number }
  | {
      kind: "arm";
      /** The part each present joint's ID belongs to (the first, when two share an ID). */
      parts: Partial<Record<JointId, string>>;
      /** IDs 1–6 no servo in the design has: those joints stay at their middle. */
      missing: JointId[];
      /** IDs two or more servos share. */
      shared: JointId[];
    };

/** The bus ID a placed STS3215 is set to (its `id` setting, 1 when unset), as the device model reads it. */
function busId(settings: Record<string, unknown>): number {
  const raw = Number(settings.id ?? 1);
  return Number.isFinite(raw) ? Math.min(253, Math.max(1, Math.round(raw))) : 1;
}

/** Whether the design is an arm the view can show, and which joints it has. */
export function armIn(design: Design): Arm {
  const servos = design.parts.filter((p) => p.type === SERVO_TYPE);
  const parts: Partial<Record<JointId, string>> = {};
  const shared = new Set<JointId>();
  for (const p of servos) {
    const id = busId(p.settings);
    if (!isJointId(id)) continue;
    if (parts[id]) shared.add(id);
    else parts[id] = p.id;
  }
  if (!Object.keys(parts).length) return { kind: "none", servos: servos.length };
  return {
    kind: "arm",
    parts,
    missing: JOINT_IDS.filter((id) => !parts[id]),
    shared: JOINT_IDS.filter((id) => shared.has(id)),
  };
}

/**
 * The six actuator targets, radians, in ARM_JOINTS order. A joint follows the
 * horn of the design's STS3215 whose live bus ID (the visual's, which code can
 * change) is the joint's; the first such servo in the design's order wins. A
 * joint with no servo, or whose servo isn't simulated (no visual: not ready,
 * no console running), holds the servo's middle, where every simulated
 * STS3215 starts.
 */
export function jointTargets(design: Design, visuals: ReadonlyMap<string, SimVisual> | null): number[] {
  const horn = new Map<number, number>();
  if (visuals)
    for (const p of design.parts) {
      if (p.type !== SERVO_TYPE) continue;
      const v = visuals.get(p.id);
      if (v?.kind !== "busServo" || horn.has(v.id)) continue;
      horn.set(v.id, v.angle);
    }
  return ARM_JOINTS.map((j) => {
    const deg = horn.get(j.id);
    return deg === undefined ? stepsToJoint(MID_STEPS, j) : degreesToJoint(deg, j);
  });
}

/** Radians as whole degrees, for the readout. */
export const toDegrees = (rad: number): number => Math.round((rad * 180) / Math.PI);

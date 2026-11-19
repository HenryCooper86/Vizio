// Which arm the 3D view can show, and where its joints should be: a pure
// mapping from the design and the console's visuals (no DOM, no wasm).
//
// The arm is MuJoCo Menagerie's SO-ARM100 (model/so_arm100.xml), built from
// six STS3215 bus servos. Bus IDs 1 to 6 are its joints in the LeRobot
// convention for the SO-100 (shoulder pan, shoulder lift, elbow flex, wrist
// flex, wrist roll, gripper), which the MJCF names Rotation, Pitch, Elbow,
// Wrist_Pitch, Wrist_Roll and Jaw, its six position actuators in that order.
//
// A servo position maps to a joint angle like this (ruling R156):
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

import { isJointId, JOINT_IDS, takesJoint, type JointId } from "../design/joint";
import type { Design } from "../design/types";
import type { SimVisual } from "../sim/types";

export const SERVO_TYPE = "sts3215";
/** Steps in one turn of an STS3215, and its middle position. */
export const STEPS = 4096;
export const MID_STEPS = 2048;

export type { JointId };
export type ArmJoint = {
  /** The bus ID that drives this joint: 1–6 on the arms, up to 25 on the Asimov 1. */
  id: number;
  /** The joint's and its actuator's name in the MJCF. */
  name: string;
  /** The joint's range in the MJCF, radians. */
  range: readonly [number, number];
  /** The joint's home angle, radians, where its robot's middle is "home": its drive's authored target in the maker's package (R168). Absent: 0. */
  home?: number;
};

export const ARM_JOINTS: readonly ArmJoint[] = [
  { id: 1, name: "Rotation", range: [-1.92, 1.92] }, // shoulder pan
  { id: 2, name: "Pitch", range: [-3.32, 0.174] }, // shoulder lift
  { id: 3, name: "Elbow", range: [-0.174, 3.14] }, // elbow flex
  { id: 4, name: "Wrist_Pitch", range: [-1.66, 1.66] }, // wrist flex
  { id: 5, name: "Wrist_Roll", range: [-2.79, 2.79] }, // wrist roll
  { id: 6, name: "Jaw", range: [-0.174, 1.75] }, // gripper
];
export { JOINT_IDS };

/**
 * A robot the view can draw: its model, its six joints by bus ID, and which
 * joint angle a servo's middle (2048) stands for. The SO-ARM100 is the arm
 * the servos are really part of. The Comau N-220-27 (rulings R158) is a
 * second body for the same six positions: an industrial arm no hobby servo
 * drives, shown so the same code can be watched on a six-axis robot. Its
 * joints are joint_1 to joint_6 of Comau's own model, bus ID n driving axis
 * n, and a servo's middle is the axis's zero: the pose Comau's package is
 * drawn in, with each axis's limits (the model's) on either side of it.
 */
export type RobotId =
  | "so-arm100"
  | "so-101"
  | "low-cost-arm"
  | "unitree-go2"
  | "comau-n220"
  | "franka-fr3"
  | "fanuc-crx10ia"
  | "comau-s18"
  | "asimov-1"
  | "deep-lite3"
  | "deep-x30"
  | "deep-m20"
  | "franka-fr3-duo"
  | "fanuc-crx5ia"
  | "fanuc-crx20ial"
  | "agibot-g2";
export type Robot = {
  id: RobotId;
  joints: readonly ArmJoint[];
  /** The joint angle at the servo's middle: the middle of the joint's range, the model's zero, or the joint's authored home (R168). */
  middle: "range" | "zero" | "home";
};

/** The MJCF's own limits (model-comau/comau_n220.xml, read from Comau's USD); arm.test.ts holds these to the file. */
export const COMAU_JOINTS: readonly ArmJoint[] = [
  { id: 1, name: "joint_1", range: [-3.1415, 3.1415] },
  { id: 2, name: "joint_2", range: [-1.3439, 1.3264] },
  { id: 3, name: "joint_3", range: [-2.9147, 1.2915] },
  { id: 4, name: "joint_4", range: [-3.4906, 3.4906] },
  { id: 5, name: "joint_5", range: [-2.1816, 2.1816] },
  { id: 6, name: "joint_6", range: [-3.4906, 3.4906] },
];

/**
 * Four more bodies from MuJoCo Menagerie (rulings R162), each made by
 * tools/convert_menagerie.py; `robots.test.ts` holds every name and range
 * below to the shipped MJCF, loaded by the real engine.
 *
 * The SO-101 (The Robot Studio's successor to the SO-ARM100, the same six
 * STS3215s and the same IDs) and the Low-Cost Robot Arm (Alexander Koch's,
 * six Dynamixels in the same six roles): a servo's middle is the middle of
 * the joint's range, as on the SO-ARM100.
 */
export const SO101_JOINTS: readonly ArmJoint[] = [
  { id: 1, name: "shoulder_pan", range: [-1.91986, 1.91986] },
  { id: 2, name: "shoulder_lift", range: [-1.74533, 1.74533] },
  { id: 3, name: "elbow_flex", range: [-1.69, 1.69] },
  { id: 4, name: "wrist_flex", range: [-1.65806, 1.65806] },
  { id: 5, name: "wrist_roll", range: [-2.74385, 2.84121] },
  { id: 6, name: "gripper", range: [-0.17453, 1.74533] },
];
export const LOW_COST_JOINTS: readonly ArmJoint[] = [
  { id: 1, name: "base_rotation", range: [-2.2, 2.2] },
  { id: 2, name: "pitch", range: [-1.57, 0.6] },
  { id: 3, name: "elbow", range: [-1.57, 1.45] },
  { id: 4, name: "wrist_pitch", range: [-2.0, 2.0] },
  { id: 5, name: "wrist_roll", range: [-3.14, 3.14] },
  { id: 6, name: "gripper", range: [-1.6, 0.032] },
];
/**
 * The Unitree Go2, a quadruped: twelve joints, three a leg (hip abduction,
 * thigh, calf), in the MJCF's actuator order (front left, front right, rear
 * left, rear right). No hobby servo drives one; like the Comau it is a body
 * for servo positions, bus ID n driving the nth joint. The calf's range does
 * not include zero, so a servo's middle is the middle of each range, which
 * is close to the pose the model's makers call home.
 */
const GO2_LEGS = ["FL", "FR", "RL", "RR"] as const;
const GO2_LEG: readonly (readonly [string, (front: boolean) => readonly [number, number]])[] = [
  ["hip", () => [-1.0472, 1.0472]],
  ["thigh", (front) => (front ? [-1.5708, 3.4907] : [-0.5236, 4.5379])],
  ["calf", () => [-2.7227, -0.83776]],
];
export const GO2_JOINTS: readonly ArmJoint[] = GO2_LEGS.flatMap((leg, l) =>
  GO2_LEG.map(([part, range], k) => ({ id: l * 3 + k + 1, name: `${leg}_${part}`, range: range(leg[0] === "F") })),
);

/**
 * Four robots from their makers' SimReady USD packages (rulings R168), each
 * made by tools/convert_simready.py, which reads every joint, limit and home
 * angle from the USD stage; `robots.test.ts` holds every name, range and home
 * below to the shipped MJCF. Bus ID n drives the nth joint of the package's
 * robot schema, and a servo's middle is the joint's home: its drive's
 * authored target (the FR3's is its ready pose; the others' are zero).
 */
export const FR3_JOINTS: readonly ArmJoint[] = [
  { id: 1, name: "fr3v2_1_joint1", range: [-2.90074, 2.90074] },
  { id: 2, name: "fr3v2_1_joint2", range: [-1.83609, 1.83609], home: -0.785398 },
  { id: 3, name: "fr3v2_1_joint3", range: [-2.90074, 2.90074] },
  { id: 4, name: "fr3v2_1_joint4", range: [-3.07702, -0.116937], home: -2.35619 },
  { id: 5, name: "fr3v2_1_joint5", range: [-2.8763, 2.8763] },
  { id: 6, name: "fr3v2_1_joint6", range: [0.439823, 4.62163], home: 1.5708 },
  { id: 7, name: "fr3v2_1_joint7", range: [-3.05083, 3.05083], home: 0.785398 },
];
export const CRX_JOINTS: readonly ArmJoint[] = [
  { id: 1, name: "J1", range: [-3.31613, 3.31613] },
  { id: 2, name: "J2", range: [-3.13985, 3.13985] },
  { id: 3, name: "J3", range: [-1.23918, 4.38078] },
  { id: 4, name: "J4", range: [-3.31613, 3.31613] },
  { id: 5, name: "J5", range: [-3.13985, 3.13985] },
  { id: 6, name: "J6", range: [-3.92699, 3.92699] },
];
export const S18_JOINTS: readonly ArmJoint[] = [
  { id: 1, name: "joint_1", range: [-3.1416, 3.1416] },
  { id: 2, name: "joint_2", range: [-1.5708, 2.7925] },
  { id: 3, name: "joint_3", range: [-2.094, 2.967] },
  { id: 4, name: "joint_4", range: [-3.4906, 3.4906] },
  { id: 5, name: "joint_5", range: [-2.1816, 2.1816] },
  { id: 6, name: "joint_6", range: [-3.14159, 3.14159] },
];
/** The Asimov 1's 25 joints in its robot schema's order: legs (left, right), waist, left arm, neck, right arm. */
export const ASIMOV_JOINTS: readonly ArmJoint[] = [
  { id: 1, name: "left_hip_pitch_joint", range: [-1.57, 1.57] },
  { id: 2, name: "left_hip_roll_joint", range: [-0.785398, 0.785398] },
  { id: 3, name: "left_hip_yaw_joint", range: [-0.785398, 0.785398] },
  { id: 4, name: "left_knee_joint", range: [0, 1.5] },
  { id: 5, name: "left_ankle_pitch_joint", range: [-0.35, 0.35] },
  { id: 6, name: "left_ankle_roll_joint", range: [-0.1, 0.1] },
  { id: 7, name: "right_hip_pitch_joint", range: [-1.57, 1.57] },
  { id: 8, name: "right_hip_roll_joint", range: [-0.785398, 0.785398] },
  { id: 9, name: "right_hip_yaw_joint", range: [-0.785398, 0.785398] },
  { id: 10, name: "right_knee_joint", range: [-1.5, 0] },
  { id: 11, name: "right_ankle_pitch_joint", range: [-0.35, 0.35] },
  { id: 12, name: "right_ankle_roll_joint", range: [-0.1, 0.1] },
  { id: 13, name: "waist_yaw_joint", range: [-1.5708, 1.5708] },
  { id: 14, name: "left_shoulder_pitch_joint", range: [-3.14159, 0.872665] },
  { id: 15, name: "left_shoulder_roll_joint", range: [-1.5708, 0] },
  { id: 16, name: "left_shoulder_yaw_joint", range: [-1.5708, 1.5708] },
  { id: 17, name: "left_elbow_joint", range: [0, 2.0944] },
  { id: 18, name: "left_wrist_yaw_joint", range: [-3.14159, 3.14159] },
  { id: 19, name: "neck_yaw_joint", range: [-1.57, 1.57] },
  { id: 20, name: "neck_pitch_joint", range: [-0.314159, 0.4] },
  { id: 21, name: "right_shoulder_pitch_joint", range: [-0.872665, 3.14159] },
  { id: 22, name: "right_shoulder_roll_joint", range: [0, 1.5708] },
  { id: 23, name: "right_shoulder_yaw_joint", range: [-1.5708, 1.5708] },
  { id: 24, name: "right_elbow_joint", range: [-2.0944, 0] },
  { id: 25, name: "right_wrist_yaw_joint", range: [-3.14159, 3.14159] },
];

/**
 * More robots from SimReady packages (rulings R172), by the same converter and held to their MJCF the
 * same way. DEEP Robotics' quadrupeds (the Lite3, the X30 and the wheel-legged M20, whose four wheels
 * turn freely: their targets are kept within one turn): a servo's middle is the middle of each joint's
 * range, as on the Go2, since the packages' own targets leave the legs straight or outside their limits.
 * The Franka FR3 Duo (two FR3s on one mount, left arm first), two more FANUC CRX sizes, and AgiBot's G2:
 * its body (1–5), head (6–8), arms and grippers, in its package's order; its wheeled base is welded.
 */
export const LITE3_JOINTS: readonly ArmJoint[] = [
  { id: 1, name: "FL_HipX_joint", range: [-0.523, 0.523] },
  { id: 2, name: "FL_HipY_joint", range: [-2.67, 0.314] },
  { id: 3, name: "FL_Knee_joint", range: [0.524, 2.792], home: 0.524 },
  { id: 4, name: "FR_HipX_joint", range: [-0.523, 0.523] },
  { id: 5, name: "FR_HipY_joint", range: [-2.67, 0.314] },
  { id: 6, name: "FR_Knee_joint", range: [0.524, 2.792], home: 0.524 },
  { id: 7, name: "HL_HipX_joint", range: [-0.523, 0.523] },
  { id: 8, name: "HL_HipY_joint", range: [-2.67, 0.314] },
  { id: 9, name: "HL_Knee_joint", range: [0.524, 2.792], home: 0.524 },
  { id: 10, name: "HR_HipX_joint", range: [-0.523, 0.523] },
  { id: 11, name: "HR_HipY_joint", range: [-2.67, 0.314] },
  { id: 12, name: "HR_Knee_joint", range: [0.524, 2.792], home: 0.524 },
];
export const X30_JOINTS: readonly ArmJoint[] = [
  { id: 1, name: "FL_HipX_joint", range: [-0.323, 0.585] },
  { id: 2, name: "FR_HipX_joint", range: [-0.585, 0.323] },
  { id: 3, name: "HL_HipX_joint", range: [-0.323, 0.585] },
  { id: 4, name: "HR_HipX_joint", range: [-0.585, 0.323] },
  { id: 5, name: "FL_HipY_joint", range: [-2.967, 0.262] },
  { id: 6, name: "FL_Knee_joint", range: [0.349, 2.531] },
  { id: 7, name: "FR_HipY_joint", range: [-2.967, 0.262] },
  { id: 8, name: "FR_Knee_joint", range: [0.349, 2.531] },
  { id: 9, name: "HL_HipY_joint", range: [-2.967, 0.262] },
  { id: 10, name: "HL_Knee_joint", range: [0.349, 2.531] },
  { id: 11, name: "HR_HipY_joint", range: [-2.967, 0.262] },
  { id: 12, name: "HR_Knee_joint", range: [0.349, 2.531] },
];
export const M20_JOINTS: readonly ArmJoint[] = [
  { id: 1, name: "fl_hipx_joint", range: [-0.436, 0.611] },
  { id: 2, name: "fr_hipx_joint", range: [-0.611, 0.436] },
  { id: 3, name: "hl_hipx_joint", range: [-0.436, 0.611] },
  { id: 4, name: "hr_hipx_joint", range: [-0.611, 0.436] },
  { id: 5, name: "fl_hipy_joint", range: [-2.286, 2.583] },
  { id: 6, name: "fl_knee_joint", range: [-2.809, 2.792] },
  { id: 7, name: "fl_wheel_joint", range: [-3.14159, 3.14159] },
  { id: 8, name: "fr_hipy_joint", range: [-2.286, 2.583] },
  { id: 9, name: "fr_knee_joint", range: [-2.809, 2.792] },
  { id: 10, name: "fr_wheel_joint", range: [-3.14159, 3.14159] },
  { id: 11, name: "hl_hipy_joint", range: [-2.583, 2.286] },
  { id: 12, name: "hl_knee_joint", range: [-2.792, 2.809] },
  { id: 13, name: "hl_wheel_joint", range: [-3.14159, 3.14159] },
  { id: 14, name: "hr_hipy_joint", range: [-2.583, 2.286] },
  { id: 15, name: "hr_knee_joint", range: [-2.792, 2.809] },
  { id: 16, name: "hr_wheel_joint", range: [-3.14159, 3.14159] },
];
export const FR3_DUO_JOINTS: readonly ArmJoint[] = [
  { id: 1, name: "left_fr3v2_1_joint1", range: [-2.90074, 2.90074] },
  { id: 2, name: "left_fr3v2_1_joint2", range: [-1.83609, 1.83609], home: -0.785398 },
  { id: 3, name: "left_fr3v2_1_joint3", range: [-2.90074, 2.90074] },
  { id: 4, name: "left_fr3v2_1_joint4", range: [-3.07702, -0.116937], home: -2.35619 },
  { id: 5, name: "left_fr3v2_1_joint5", range: [-2.8763, 2.8763] },
  { id: 6, name: "left_fr3v2_1_joint6", range: [0.439823, 4.62163], home: 1.5708 },
  { id: 7, name: "left_fr3v2_1_joint7", range: [-3.05083, 3.05083], home: 0.785398 },
  { id: 8, name: "right_fr3v2_1_joint1", range: [-2.90074, 2.90074] },
  { id: 9, name: "right_fr3v2_1_joint2", range: [-1.83609, 1.83609], home: -0.785398 },
  { id: 10, name: "right_fr3v2_1_joint3", range: [-2.90074, 2.90074] },
  { id: 11, name: "right_fr3v2_1_joint4", range: [-3.07702, -0.116937], home: -2.35619 },
  { id: 12, name: "right_fr3v2_1_joint5", range: [-2.8763, 2.8763] },
  { id: 13, name: "right_fr3v2_1_joint6", range: [0.439823, 4.62163], home: 1.5708 },
  { id: 14, name: "right_fr3v2_1_joint7", range: [-3.05083, 3.05083], home: 0.785398 },
];
export const CRX5_JOINTS: readonly ArmJoint[] = [
  { id: 1, name: "J1", range: [-3.49066, 3.49066] },
  { id: 2, name: "J2", range: [-3.13985, 3.13985] },
  { id: 3, name: "J3", range: [-1.18682, 4.32842] },
  { id: 4, name: "J4", range: [-3.31613, 3.31613] },
  { id: 5, name: "J5", range: [-3.13985, 3.13985] },
  { id: 6, name: "J6", range: [-3.92699, 3.92699] },
];
export const CRX20_JOINTS: readonly ArmJoint[] = [
  { id: 1, name: "J1", range: [-3.13985, 3.13985] },
  { id: 2, name: "J2", range: [-3.13985, 3.13985] },
  { id: 3, name: "J3", range: [-4.71239, 4.71239] },
  { id: 4, name: "J4", range: [-3.31613, 3.31613] },
  { id: 5, name: "J5", range: [-3.13985, 3.13985] },
  { id: 6, name: "J6", range: [-3.92699, 3.92699] },
];
export const G2_JOINTS: readonly ArmJoint[] = [
  { id: 1, name: "idx01_body_joint1", range: [-1.0822, 0.0001] },
  { id: 2, name: "idx02_body_joint2", range: [-0.0001, 2.653] },
  { id: 3, name: "idx03_body_joint3", range: [-1.907, 1.039] },
  { id: 4, name: "idx04_body_joint4", range: [-0.4364, 0.4364] },
  { id: 5, name: "idx05_body_joint5", range: [-3.0456, 3.0456] },
  { id: 6, name: "idx11_head_joint1", range: [-0.781, 0.781] },
  { id: 7, name: "idx12_head_joint2", range: [-0.151, 0.151] },
  { id: 8, name: "idx13_head_joint3", range: [-0.0181, 0.5231] },
  { id: 9, name: "idx21_arm_l_joint1", range: [-3.0718, 3.0718] },
  { id: 10, name: "idx61_arm_r_joint1", range: [-3.0718, 3.0718] },
  { id: 11, name: "idx22_arm_l_joint2", range: [-2.0595, 2.0595] },
  { id: 12, name: "idx23_arm_l_joint3", range: [-3.0718, 3.0718] },
  { id: 13, name: "idx24_arm_l_joint4", range: [-2.4959, 1.0123] },
  { id: 14, name: "idx25_arm_l_joint5", range: [-3.0718, 3.0718] },
  { id: 15, name: "idx26_arm_l_joint6", range: [-1.0123, 1.0123] },
  { id: 16, name: "idx27_arm_l_joint7", range: [-1.5359, 1.5359] },
  { id: 17, name: "idx31_gripper_l_inner_joint1", range: [-0.785398, 0] },
  { id: 18, name: "idx62_arm_r_joint2", range: [-2.0595, 2.0595] },
  { id: 19, name: "idx63_arm_r_joint3", range: [-3.0718, 3.0718] },
  { id: 20, name: "idx64_arm_r_joint4", range: [-2.4959, 1.0123] },
  { id: 21, name: "idx65_arm_r_joint5", range: [-3.0718, 3.0718] },
  { id: 22, name: "idx66_arm_r_joint6", range: [-1.0123, 1.0123] },
  { id: 23, name: "idx67_arm_r_joint7", range: [-1.5359, 1.5359] },
  { id: 24, name: "idx71_gripper_r_inner_joint1", range: [-0.785398, 0] },
];

export const ROBOTS: Readonly<Record<RobotId, Robot>> = {
  "so-arm100": { id: "so-arm100", joints: ARM_JOINTS, middle: "range" },
  "so-101": { id: "so-101", joints: SO101_JOINTS, middle: "range" },
  "low-cost-arm": { id: "low-cost-arm", joints: LOW_COST_JOINTS, middle: "range" },
  "unitree-go2": { id: "unitree-go2", joints: GO2_JOINTS, middle: "range" },
  "comau-n220": { id: "comau-n220", joints: COMAU_JOINTS, middle: "zero" },
  "franka-fr3": { id: "franka-fr3", joints: FR3_JOINTS, middle: "home" },
  "fanuc-crx10ia": { id: "fanuc-crx10ia", joints: CRX_JOINTS, middle: "home" },
  "comau-s18": { id: "comau-s18", joints: S18_JOINTS, middle: "home" },
  "asimov-1": { id: "asimov-1", joints: ASIMOV_JOINTS, middle: "home" },
  "deep-lite3": { id: "deep-lite3", joints: LITE3_JOINTS, middle: "range" },
  "deep-x30": { id: "deep-x30", joints: X30_JOINTS, middle: "range" },
  "deep-m20": { id: "deep-m20", joints: M20_JOINTS, middle: "range" },
  "franka-fr3-duo": { id: "franka-fr3-duo", joints: FR3_DUO_JOINTS, middle: "home" },
  "fanuc-crx5ia": { id: "fanuc-crx5ia", joints: CRX5_JOINTS, middle: "home" },
  "fanuc-crx20ial": { id: "fanuc-crx20ial", joints: CRX20_JOINTS, middle: "home" },
  "agibot-g2": { id: "agibot-g2", joints: G2_JOINTS, middle: "home" },
};
export const ROBOT_IDS = Object.keys(ROBOTS) as RobotId[];
export const DEFAULT_ROBOT: RobotId = "so-arm100";
/** The highest bus ID any robot has a joint for: a servo with an ID up to this is part of something the view can show. */
export const MAX_JOINT_ID = Math.max(...Object.values(ROBOTS).flatMap((r) => r.joints.map((j) => j.id)));
export const isRobotId = (v: unknown): v is RobotId => typeof v === "string" && Object.prototype.hasOwnProperty.call(ROBOTS, v);


/** The joint angle the servo's middle (2048) stands for: the middle of the MJCF range. */
export const jointMiddle = (j: ArmJoint): number => (j.range[0] + j.range[1]) / 2;

/** A servo position in steps (0..4095) as the joint's angle in radians, clamped to its range. */
export function stepsToJoint(steps: number, j: ArmJoint, middle: Robot["middle"] = "range"): number {
  const rad = (middle === "zero" ? 0 : middle === "home" ? (j.home ?? 0) : jointMiddle(j)) + ((steps - MID_STEPS) * 2 * Math.PI) / STEPS;
  return Math.min(j.range[1], Math.max(j.range[0], rad));
}

/**
 * A hobby servo's horn (degrees, 0–180) as the joint's angle (R161): its
 * middle, 90°, is where a bus servo's middle is, and a degree of horn is a
 * degree of joint, clamped to the joint's range like any other target.
 */
export const hobbyToJoint = (deg: number, j: ArmJoint, middle: Robot["middle"] = "range"): number => degreesToJoint(deg + 90, j, middle);

/** The console's horn angle (degrees, 0–360: steps × 360 / 4096) as the joint's angle in radians. */
export const degreesToJoint = (deg: number, j: ArmJoint, middle: Robot["middle"] = "range"): number => stepsToJoint((deg * STEPS) / 360, j, middle);

export type Arm =
  /** No STS3215 with a bus ID any robot has a joint for and no hobby servo given a joint: nothing to show. */
  | { kind: "none"; servos: number }
  | {
      kind: "arm";
      /** The part each present joint's ID belongs to (the first, when two share an ID). */
      parts: Partial<Record<number, string>>;
      /** The robot's IDs no servo in the design has: those joints stay at their middle. */
      missing: number[];
      /** IDs of the robot's that two or more servos share. */
      shared: number[];
      /** Every joint here is a hobby servo's (told by the part, not by a bus ID): the view words its notes for that. */
      hobby: boolean;
    };

/** The bus ID a placed STS3215 is set to (its `id` setting, 1 when unset), as the device model reads it. */
function busId(settings: Record<string, unknown>): number {
  const raw = Number(settings.id ?? 1);
  return Number.isFinite(raw) ? Math.min(253, Math.max(1, Math.round(raw))) : 1;
}

/**
 * Whether the design has servos the view can show, and which of `robot`'s joints they are.
 * There is something to show when any servo's ID is one some robot has a joint for (so the
 * picker stays in reach); the parts, missing and shared IDs are told for the robot chosen.
 */
/** The highest joint a design's servos stand for (an STS3215's bus ID, a hobby servo's joint), or 0. */
export function topJointId(design: Design): number {
  let top = 0;
  for (const p of design.parts) {
    const id = p.type === SERVO_TYPE ? busId(p.settings) : takesJoint(p.type) ? p.joint : undefined;
    if (id !== undefined && Number.isInteger(id) && id >= 1 && id <= MAX_JOINT_ID) top = Math.max(top, id);
  }
  return top;
}

/**
 * The robot a design opens on until the maker picks one for it (R167): the
 * arm up to six joints, else the robot with as many joints as its highest
 * servo ID (R172), else the humanoid (the Asimov 1, R171).
 */
export function defaultRobotFor(design: Design): RobotId {
  const top = topJointId(design);
  if (top <= 6) return DEFAULT_ROBOT;
  // By how many joints the design has servos for: a dog's twelve, the two-armed Duo's fourteen, the
  // wheel-legged dog's sixteen, the G2's twenty-four (R172); anything else past an arm is the humanoid.
  return top === 12 ? "deep-lite3" : top === 14 ? "franka-fr3-duo" : top === 16 ? "deep-m20" : top === 24 ? "agibot-g2" : "asimov-1";
}

export function armIn(design: Design, robot: Robot = ROBOTS[DEFAULT_ROBOT]): Arm {
  const servos = design.parts.filter((p) => p.type === SERVO_TYPE);
  const first = new Map<number, string>();
  const shared = new Set<number>();
  let bus = false;
  for (const p of design.parts) {
    const id = p.type === SERVO_TYPE ? busId(p.settings) : takesJoint(p.type) ? p.joint : undefined;
    if (id === undefined || !Number.isInteger(id) || id < 1 || id > MAX_JOINT_ID) continue;
    if (p.type === SERVO_TYPE) bus = true;
    if (first.has(id)) shared.add(id);
    else first.set(id, p.id);
  }
  if (!first.size) return { kind: "none", servos: servos.length };
  const ids = robot.joints.map((j) => j.id);
  const parts: Partial<Record<number, string>> = {};
  for (const id of ids) if (first.has(id)) parts[id] = first.get(id);
  return {
    kind: "arm",
    parts,
    missing: ids.filter((id) => !first.has(id)),
    shared: ids.filter((id) => shared.has(id)),
    hobby: !bus,
  };
}

/**
 * The six actuator targets, radians, in the robot's joint order (bus IDs 1 to 6). A joint follows the
 * horn of the design's STS3215 whose live bus ID (the visual's, which code can
 * change) is the joint's; the first such servo in the design's order wins. A
 * joint with no servo, or whose servo isn't simulated (no visual: not ready,
 * no console running), holds the servo's middle, where every simulated
 * STS3215 starts.
 */
export function jointTargets(design: Design, visuals: ReadonlyMap<string, SimVisual> | null, robot: Robot = ROBOTS[DEFAULT_ROBOT]): number[] {
  const horn = new Map<number, number>();
  if (visuals)
    for (const p of design.parts) {
      const v = visuals.get(p.id);
      // A hobby servo given a joint (R161): its 0–180° horn, 90° at the joint's middle.
      if (takesJoint(p.type) && p.joint && v?.kind === "servo" && !horn.has(p.joint)) horn.set(p.joint, v.angle + 90);
      if (p.type !== SERVO_TYPE) continue;
      if (v?.kind !== "busServo" || horn.has(v.id)) continue;
      horn.set(v.id, v.angle);
    }
  return robot.joints.map((j) => {
    const deg = horn.get(j.id);
    return deg === undefined ? stepsToJoint(MID_STEPS, j, robot.middle) : degreesToJoint(deg, j, robot.middle);
  });
}

/** Radians as whole degrees, for the readout. */
export const toDegrees = (rad: number): number => Math.round((rad * 180) / Math.PI);

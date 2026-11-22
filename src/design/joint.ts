// Which joint of the 3D arm a placed hobby servo stands for (ruling R161).
// An STS3215 says it with its bus ID; a hobby servo has no ID, so the maker
// says it on the part. It changes nothing electrical: no check reads it.

export type JointId = 1 | 2 | 3 | 4 | 5 | 6;
export const JOINT_IDS: readonly JointId[] = [1, 2, 3, 4, 5, 6];

/** The part types that can be given a joint: the hobby servos, whose horn the console already simulates. */
export const JOINT_SERVO_TYPES: readonly string[] = ["sg90", "mg90s", "mg996r"];
export const takesJoint = (type: string): boolean => JOINT_SERVO_TYPES.includes(type);
export const isJointId = (v: unknown): v is JointId => typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 6;

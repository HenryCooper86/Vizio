// The challenges' ids, easiest first. Kept apart from the data (defs.ts) so the
// code that runs on the first load, the memory and the hiding, never pulls
// the designs in with it.

export const CHALLENGE_IDS = [
  "ping",
  "double-echo",
  "two-motors",
  "bump-button",
  "separate-batteries",
  "nine-volts",
  "bumper-switch",
  "small-flight-battery",
  "full-speed",
  "esp-motor-driver",
  "gripper",
  "camera-cable",
] as const;

export type ChallengeId = (typeof CHALLENGE_IDS)[number];

export const isChallengeId = (v: unknown): v is ChallengeId =>
  typeof v === "string" && (CHALLENGE_IDS as readonly string[]).includes(v);

/** The id of a run that came from a teacher's link rather than the list. */
export const SHARED_ID = "shared" as const;

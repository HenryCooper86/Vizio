// How the 3D view and the diagram point at each other (R193): which servo part
// drives which joint row, which joints just got a new target, and the servo-like
// speed a joint may move at. Pure, so tests need no WebGL.

import type { ArmJoint } from "./arm";

/** The part that drives each of a robot's joints, in joint order: `parts` maps a bus ID (or a hobby servo's joint) to a part id. */
export function jointParts(joints: readonly ArmJoint[], parts: Partial<Record<number, string>>): (string | null)[] {
  return joints.map((j) => parts[j.id] ?? null);
}

/** The joint a part drives, or -1. */
export function jointOfPart(joints: readonly ArmJoint[], parts: Partial<Record<number, string>>, partId: string | null | undefined): number {
  if (!partId) return -1;
  return jointParts(joints, parts).indexOf(partId);
}

/** The joints whose target moved by more than `eps` radians between two readings (a missing earlier reading counts as unmoved). */
export function movedJoints(prev: readonly number[] | null, next: readonly number[], eps = 0.01): number[] {
  if (!prev) return [];
  const out: number[] = [];
  next.forEach((t, i) => {
    if (Number.isFinite(t) && Number.isFinite(prev[i]) && Math.abs(t - prev[i]) > eps) out.push(i);
  });
  return out;
}

/**
 * How fast a joint may turn toward its target, radians a second: an STS3215's
 * "0.222sec/60°" at 12 V (sts3215.ts, from the maker's page), 270° a second.
 * The catalog has no speed figure for the hobby servos, so the same rate serves
 * them as an estimate; it only keeps a command from snapping a joint across
 * its range, and a loaded joint is slower still (the position actuators' own
 * gains decide that).
 */
export const SERVO_RATE = (60 / 0.222) * (Math.PI / 180);

/** One step of a command toward its target at `rate` rad/s over `dt` seconds. */
export function slew(current: number, want: number, rate: number, dt: number): number {
  const max = rate * dt;
  const d = want - current;
  return Math.abs(d) <= max ? want : current + Math.sign(d) * max;
}

/** How long a joint stays marked after its target changed, ms. */
export const MOVED_MS = 1400;

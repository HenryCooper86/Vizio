import * as T from "three";
import { createId } from "../model/id";
import { robotAssembly } from "../robotics/registry";
import { poseFor } from "../spatial/layout";
import type {
  MotionKeyframe,
  MotionScenario,
  SimulationFrame,
} from "../model/prototyping";
import type { Pose3D, Project } from "../model/types";
import type { RobotArticulation, RobotControl } from "../robotics/types";

/** Evaluations and collision samples happen on a fixed 1/60 s grid. */
export const SAMPLE_HZ = 60;
export const SAMPLE_STEP = 1 / SAMPLE_HZ;
export const MIN_DURATION = 0.1;
export const MAX_DURATION = 120;
export const MAX_KEYFRAMES = 240;
/** Keyframe times must differ by more than this to count as unique. */
export const TIME_EPSILON = 1e-6;

/** Free roots are the vehicle and components not mounted on a host. */
export type MotionContext = {
  freeRoots: ReadonlySet<string>;
  /** Joint control definitions per robot host; keyed by item id. */
  robots: ReadonlyMap<string, readonly RobotControl[]>;
};

export function motionContext(project: Project): MotionContext {
  const freeRoots = new Set<string>();
  const robots = new Map<string, readonly RobotControl[]>();
  if (project.vehicle) freeRoots.add(project.vehicle.id);
  for (const item of project.items) {
    if (item.kind !== "component") continue;
    if (!item.mount) freeRoots.add(item.id);
    const rig = robotAssembly(item.asset);
    if (rig) robots.set(item.id, rig.controls);
  }
  return { freeRoots, robots };
}

export function sortedKeyframes(scenario: MotionScenario): MotionKeyframe[] {
  return [...scenario.keyframes].sort((a, b) => a.time - b.time);
}

/**
 * Labels of rendered roots whose custom model geometry is still pending or
 * missing. Collision sampling over placeholder geometry would fabricate
 * clear/contact evidence, so runs must refuse to start while this is non-empty.
 */
export function unloadedGeometry(
  project: Project,
  roots: ReadonlyMap<string, T.Object3D>,
): string[] {
  const labels = new Map<string, string>();
  if (project.vehicle) labels.set(project.vehicle.id, project.vehicle.label);
  for (const item of project.items) labels.set(item.id, item.label);
  const unloaded: string[] = [];
  for (const [id, root] of roots) {
    const state = root.userData.simulationGeometry;
    if (state === "pending" || state === "missing")
      unloaded.push(`${labels.get(id) ?? id} (${state})`);
  }
  return unloaded;
}

export function clampPlayhead(time: number, duration: number): number {
  return Math.min(Math.max(time, 0), duration);
}

// Scratch objects keep interpolation allocation-free on the 60 Hz path.
const eulerA = new T.Euler();
const eulerB = new T.Euler();
const quatA = new T.Quaternion();
const quatB = new T.Quaternion();
const quatOut = new T.Quaternion();
const eulerOut = new T.Euler();

/** Linear position/scale, shortest-arc rotation via quaternion slerp. */
export function lerpPose(a: Pose3D, b: Pose3D, t: number): Pose3D {
  if (t <= 0) return a;
  if (t >= 1) return b;
  eulerA.set(
    T.MathUtils.degToRad(a.rx),
    T.MathUtils.degToRad(a.ry),
    T.MathUtils.degToRad(a.rz),
    "XYZ",
  );
  eulerB.set(
    T.MathUtils.degToRad(b.rx),
    T.MathUtils.degToRad(b.ry),
    T.MathUtils.degToRad(b.rz),
    "XYZ",
  );
  quatA.setFromEuler(eulerA);
  quatB.setFromEuler(eulerB);
  quatOut.slerpQuaternions(quatA, quatB, t);
  eulerOut.setFromQuaternion(quatOut, "XYZ");
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
    rx: T.MathUtils.radToDeg(eulerOut.x),
    ry: T.MathUtils.radToDeg(eulerOut.y),
    rz: T.MathUtils.radToDeg(eulerOut.z),
    scale: a.scale + (b.scale - a.scale) * t,
  };
}

/**
 * Interpolated joint value. A control missing from a keyframe uses the rig
 * neutral for that keyframe; the result is clamped to the control limits.
 */
export function lerpJoint(
  control: RobotControl,
  a: RobotArticulation | undefined,
  b: RobotArticulation | undefined,
  t: number,
): number {
  const va =
    a && Object.hasOwn(a.values, control.id)
      ? a.values[control.id]
      : control.neutral;
  const vb =
    b && Object.hasOwn(b.values, control.id)
      ? b.values[control.id]
      : control.neutral;
  const raw = va + (vb - va) * t;
  return Math.min(control.max, Math.max(control.min, raw));
}

export type Bracket = {
  before: MotionKeyframe;
  after: MotionKeyframe;
  alpha: number;
};

/** Surrounding keyframes for a time; clamps to the first/last keyframe. */
export function bracketKeyframes(
  frames: readonly MotionKeyframe[],
  time: number,
): Bracket | null {
  if (!frames.length) return null;
  if (time <= frames[0].time)
    return { before: frames[0], after: frames[0], alpha: 0 };
  const last = frames[frames.length - 1];
  if (time >= last.time) return { before: last, after: last, alpha: 1 };
  for (let i = 1; i < frames.length; i++) {
    const after = frames[i];
    if (time <= after.time) {
      const before = frames[i - 1];
      const span = after.time - before.time;
      return {
        before,
        after,
        alpha: span > TIME_EPSILON ? (time - before.time) / span : 1,
      };
    }
  }
  return { before: last, after: last, alpha: 1 };
}

/**
 * Deterministic frame at a scenario time: positions lerp, rotations take the
 * shortest arc, joints fall back to rig neutrals and clamp to limits. Ids that
 * appear in only one bracketing keyframe hold their captured value, so design
 * edits between captures never invent motion. Pure: same inputs, same output.
 */
export function evaluateMotionFrame(
  scenario: MotionScenario,
  time: number,
  context: MotionContext,
): SimulationFrame {
  const bracket = bracketKeyframes(sortedKeyframes(scenario), time);
  if (!bracket) return { poses: {}, joints: {} };
  const { before, after, alpha } = bracket;
  const poses: Record<string, Pose3D> = Object.create(null);
  for (const id of new Set([
    ...Object.keys(before.poses),
    ...Object.keys(after.poses),
  ])) {
    // Item ids are arbitrary strings: inherited keys (poses['toString']) must
    // never surface as pose or articulation data.
    const p0 = Object.hasOwn(before.poses, id) ? before.poses[id] : undefined;
    const p1 = Object.hasOwn(after.poses, id) ? after.poses[id] : undefined;
    poses[id] = p0 && p1 ? lerpPose(p0, p1, alpha) : (p0 ?? p1!);
  }
  const joints: Record<string, RobotArticulation> = Object.create(null);
  for (const id of new Set([
    ...Object.keys(before.joints),
    ...Object.keys(after.joints),
  ])) {
    const controls = context.robots.get(id);
    if (!controls) continue;
    const j0 = Object.hasOwn(before.joints, id) ? before.joints[id] : undefined;
    const j1 = Object.hasOwn(after.joints, id) ? after.joints[id] : undefined;
    const values: Record<string, number> = {};
    for (const control of controls)
      values[control.id] = lerpJoint(control, j0, j1, alpha);
    joints[id] = { version: 1, values };
  }
  return { poses, joints };
}

/** Frame data captured from the current design; free-root poses, robot joints. */
export function captureFrameData(
  project: Project,
): Omit<MotionKeyframe, "id" | "time"> {
  const freeRoots = new Set<string>();
  if (project.vehicle) freeRoots.add(project.vehicle.id);
  const poses: Record<string, Pose3D> = Object.create(null);
  for (const item of project.items)
    if (item.kind === "component" && !item.mount) freeRoots.add(item.id);
  for (const item of project.vehicle
    ? [project.vehicle, ...project.items]
    : project.items) {
    if (item.kind === "note" || !freeRoots.has(item.id)) continue;
    poses[item.id] = poseFor(item, project);
  }
  const joints: Record<string, RobotArticulation> = Object.create(null);
  for (const item of project.items) {
    if (item.kind !== "component") continue;
    const rig = robotAssembly(item.asset);
    if (!rig) continue;
    const values: Record<string, number> = {};
    for (const control of rig.controls)
      values[control.id] =
        item.articulation?.values[control.id] ?? control.neutral;
    joints[item.id] = { version: 1, values };
  }
  return { poses, joints };
}

export type KeyframeEdit =
  { ok: true; scenario: MotionScenario } | { ok: false; error: string };

/** Adds a captured frame, keeping keyframes time-sorted and within bounds. */
export function addKeyframe(
  scenario: MotionScenario,
  data: Omit<MotionKeyframe, "id" | "time">,
  time: number,
  id = createId(),
): KeyframeEdit {
  if (scenario.keyframes.length >= MAX_KEYFRAMES)
    return {
      ok: false,
      error: `A scenario holds at most ${MAX_KEYFRAMES} keyframes.`,
    };
  const clamped = clampPlayhead(time, scenario.duration);
  if (
    scenario.keyframes.some((k) => Math.abs(k.time - clamped) <= TIME_EPSILON)
  )
    return { ok: false, error: "A keyframe already exists at that time." };
  const keyframe: MotionKeyframe = {
    id,
    time: clamped,
    poses: data.poses,
    joints: data.joints,
  };
  return {
    ok: true,
    scenario: {
      ...scenario,
      keyframes: [...scenario.keyframes, keyframe].sort(
        (a, b) => a.time - b.time,
      ),
    },
  };
}

export function updateKeyframe(
  scenario: MotionScenario,
  id: string,
  data: Omit<MotionKeyframe, "id" | "time">,
): MotionScenario {
  return {
    ...scenario,
    keyframes: scenario.keyframes.map((k) =>
      k.id === id ? { ...k, poses: data.poses, joints: data.joints } : k,
    ),
  };
}

export function setKeyframeTime(
  scenario: MotionScenario,
  id: string,
  time: number,
): KeyframeEdit {
  const clamped = clampPlayhead(time, scenario.duration);
  if (
    scenario.keyframes.some(
      (k) => k.id !== id && Math.abs(k.time - clamped) <= TIME_EPSILON,
    )
  )
    return { ok: false, error: "Another keyframe already uses that time." };
  return {
    ok: true,
    scenario: {
      ...scenario,
      keyframes: scenario.keyframes
        .map((k) => (k.id === id ? { ...k, time: clamped } : k))
        .sort((a, b) => a.time - b.time),
    },
  };
}

export function removeKeyframe(
  scenario: MotionScenario,
  id: string,
): MotionScenario {
  return {
    ...scenario,
    keyframes: scenario.keyframes.filter((k) => k.id !== id),
  };
}

export function validateDuration(value: number): number | null {
  if (!Number.isFinite(value) || value < MIN_DURATION || value > MAX_DURATION)
    return null;
  return value;
}

export function validateName(name: string): string | null {
  const trimmed = name.trim();
  return trimmed.length >= 1 && trimmed.length <= 80 ? trimmed : null;
}

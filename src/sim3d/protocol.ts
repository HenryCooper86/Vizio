// The messages between the 3D view and its physics worker, and the plain
// shapes of the scene the worker describes. Plain data only: the view draws
// from these, so it needs neither MuJoCo nor the model's files.

import type { RobotId } from "./arm";

export type GeomKind = "plane" | "sphere" | "capsule" | "ellipsoid" | "cylinder" | "box" | "mesh";

/** MuJoCo's geom type numbers (mjtGeom), the ones the view draws. A height field (1) is not drawn. */
export const GEOM_KINDS: Partial<Record<number, GeomKind>> = {
  0: "plane",
  2: "sphere",
  3: "capsule",
  4: "ellipsoid",
  5: "cylinder",
  6: "box",
  7: "mesh",
};

/** MuJoCo's convention for collision-only geoms in this model: group 3 is hidden, as MuJoCo's own viewer hides it by default. */
export const HIDDEN_GROUP = 3;

/** One geom as drawn: in its body's frame, MuJoCo's units (metres) and quaternion order (w, x, y, z). */
export type GeomShape = {
  body: number;
  kind: GeomKind;
  /** MuJoCo's `size` (half-extents for a box, radius and half-length for a capsule or cylinder). */
  size: [number, number, number];
  pos: [number, number, number];
  quat: [number, number, number, number];
  rgba: [number, number, number, number];
  /** Index into `SceneShape.meshes` for a mesh geom, else null. */
  mesh: number | null;
};

export type MeshShape = {
  /** x, y, z per vertex. */
  vertices: Float32Array;
  /** Three vertex indices per triangle. */
  faces: Uint32Array;
};

export type SceneShape = {
  bodies: number;
  geoms: GeomShape[];
  meshes: MeshShape[];
  /** The arm's joints, in actuator order (the names the MJCF gives them). */
  joints: string[];
  /** Every hinge and slide joint's axis, in its body's frame (R164): what the view draws for "Joint axes". */
  axes: JointAxis[];
  /** The body each of the robot's joints (in the robot's joint order) turns; the last is its tip. */
  jointBodies: number[];
  /** Whether a pull can move each body (R167): false for one welded to the world (an arm's base, a held humanoid's torso, a stand). */
  movable: boolean[];
  /** Each body's parent body (0 is the world), so the view can tell the robot from the objects and stands in its scene (R193). */
  parents?: number[];
};

export type JointAxis = { body: number; pos: [number, number, number]; axis: [number, number, number] };

/** The speeds the view offers: simulated seconds per real second. */
export const SPEEDS = [0.1, 0.25, 0.5, 1, 2] as const;
/** The most contact points one frame carries. */
export const MAX_CONTACTS = 64;

export type ToPhysics =
  /** Load MuJoCo and a robot's model (the SO-ARM100 when none is named); answered with "ready" or "failed". */
  | { type: "start"; robot?: RobotId }
  /** The six actuator targets, radians, in ARM_JOINTS order. */
  | { type: "targets"; ctrl: number[] }
  /** Step in real time (true) or hold still (false, the default after start). */
  | { type: "run"; on: boolean }
  /** Start the physics over: a fresh MjData, the arm and the cube where they began. */
  | { type: "reset" }
  /** Simulated seconds per real second (R164): clamped to the least and most of SPEEDS. */
  | { type: "speed", factor: number }
  /** One display frame of simulated time, whether running or not. */
  | { type: "step" }
  /** Joints set by hand, in the robot's joint order: a number holds that actuator there instead of its target, null gives it back. */
  | { type: "hold"; ctrl: (number | null)[] }
  /** Pull a body with a spring: `local` is the grabbed point in the body's frame, `target` where to pull it, in the world frame (metres). */
  | { type: "pull"; body: number; local: [number, number, number]; target: [number, number, number] }
  /** Let go of the pulled body. */
  | { type: "release" }
  /** Whether frames carry the contact points. */
  | { type: "show"; contacts: boolean };

export type FromPhysics =
  | { type: "ready"; scene: SceneShape }
  /** While it loads: how many of the files it needs (the engine and the robot's meshes) have arrived. */
  | { type: "progress"; done: number; total: number }
  /** Body poses (world frame) after the latest steps: 3 floats a body in `xpos`, 4 (w, x, y, z) in `xquat`; the arm's joint angles in `qpos`. */
  | { type: "frame"; time: number; xpos: Float32Array; xquat: Float32Array; qpos: Float32Array; /** Contact points (world frame, 3 floats each), when asked for with "show". */ contacts?: Float32Array }
  | { type: "failed"; message: string };

/** The transferable buffers of a message, so typed arrays move instead of being copied. */
export function transferables(m: FromPhysics): Transferable[] {
  if (m.type === "frame") return [m.xpos.buffer, m.xquat.buffer, m.qpos.buffer, ...(m.contacts ? [m.contacts.buffer] : [])];
  if (m.type === "ready") return m.scene.meshes.flatMap((x) => [x.vertices.buffer, x.faces.buffer]);
  return [];
}

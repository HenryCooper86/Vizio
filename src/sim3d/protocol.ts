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
};

export type ToPhysics =
  /** Load MuJoCo and a robot's model (the SO-ARM100 when none is named); answered with "ready" or "failed". */
  | { type: "start"; robot?: RobotId }
  /** The six actuator targets, radians, in ARM_JOINTS order. */
  | { type: "targets"; ctrl: number[] }
  /** Step in real time (true) or hold still (false, the default after start). */
  | { type: "run"; on: boolean }
  /** Start the physics over: a fresh MjData, the arm and the cube where they began. */
  | { type: "reset" };

export type FromPhysics =
  | { type: "ready"; scene: SceneShape }
  /** Body poses (world frame) after the latest steps: 3 floats a body in `xpos`, 4 (w, x, y, z) in `xquat`; the arm's joint angles in `qpos`. */
  | { type: "frame"; time: number; xpos: Float32Array; xquat: Float32Array; qpos: Float32Array }
  | { type: "failed"; message: string };

/** The transferable buffers of a message, so typed arrays move instead of being copied. */
export function transferables(m: FromPhysics): Transferable[] {
  if (m.type === "frame") return [m.xpos.buffer, m.xquat.buffer, m.qpos.buffer];
  if (m.type === "ready") return m.scene.meshes.flatMap((x) => [x.vertices.buffer, x.faces.buffer]);
  return [];
}

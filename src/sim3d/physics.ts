// The 3D view's physics: MuJoCo stepping the arm model in real time. This is
// the whole logic of the worker (./worker.ts wires it to `self`), written over
// the small part of MuJoCo's JavaScript API it uses, so tests can drive it
// with the real engine in node or with a stand-in.
//
// Real time: each tick steps as many fixed timesteps as wall time has passed,
// at most MAX_CATCH_UP_S worth (a tab that slept doesn't replay its sleep),
// then posts the bodies' poses. Reset deletes the MjData and makes a fresh
// one. Every embind object made here is deleted when it is done with.

import { SERVO_RATE, slew } from "./link";
import { DEFAULT_ROBOT, ROBOTS, type ArmJoint, type RobotId } from "./arm";
import { GEOM_KINDS, HIDDEN_GROUP, MAX_CONTACTS, SPEEDS, type FromPhysics, type GeomShape, type JointAxis, type MeshShape, type SceneShape, type ToPhysics } from "./protocol";

/** Numeric arrays of the model and data: typed-array views into the wasm heap. */
type Nums = ArrayLike<number> & { [i: number]: number };
type Handle = { delete(): void };

export interface MjModelLike extends Handle {
  readonly nbody: number;
  readonly ngeom: number;
  readonly nu: number;
  readonly opt: Handle & { timestep: number };
  readonly geom_type: Nums;
  readonly geom_group: Nums;
  readonly geom_bodyid: Nums;
  readonly geom_dataid: Nums;
  readonly geom_matid: Nums;
  readonly geom_size: Nums;
  readonly geom_pos: Nums;
  readonly geom_quat: Nums;
  readonly geom_rgba: Nums;
  readonly mat_rgba: Nums;
  readonly mesh_vert: Nums;
  readonly mesh_vertadr: Nums;
  readonly mesh_vertnum: Nums;
  readonly mesh_face: Nums;
  readonly mesh_faceadr: Nums;
  readonly mesh_facenum: Nums;
  readonly actuator_trnid: Nums;
  readonly jnt_qposadr: Nums;
  readonly njnt: number;
  readonly jnt_type: Nums;
  readonly jnt_bodyid: Nums;
  readonly jnt_pos: Nums;
  readonly jnt_axis: Nums;
  readonly body_parentid: Nums;
  readonly body_subtreemass: Nums;
  /** The body each body is welded to: 0 for one fixed to the world. */
  readonly body_weldid: Nums;
  actuator(i: number): Handle & { name: string };
}

export interface MjDataLike extends Handle {
  readonly time: number;
  readonly ctrl: Nums;
  readonly qpos: Nums;
  readonly xpos: Nums;
  readonly xquat: Nums;
  /** Each body's centre of mass, world frame. */
  readonly xipos: Nums;
  /** A force and a torque on each body (6 a body), world frame, applied at its centre of mass. */
  readonly xfrc_applied: Nums;
  readonly ncon: number;
  readonly contact: { get(i: number): (Handle & { readonly pos: Nums }) | undefined };
}

export interface MujocoLike {
  FS: { mkdir(path: string): void; writeFile(path: string, data: string | Uint8Array): void };
  MjModel: { from_xml_path(path: string): MjModelLike };
  MjData: new (model: MjModelLike) => MjDataLike;
  mj_step(m: MjModelLike, d: MjDataLike): void;
  mj_forward(m: MjModelLike, d: MjDataLike): void;
}

export type PhysicsDeps = {
  /** Loads the engine (the wasm module). */
  load(): Promise<MujocoLike>;
  /** The model's files by path relative to the model directory ("so_arm100.xml", "assets/Base.stl"), and which one to load. */
  files(robot: RobotId): Promise<{ files: Record<string, string | Uint8Array>; main: string }>;
  /** Wall clock in ms. */
  clock(): number;
  /** Calls `tick` at display rate; returns a stop function. Tests pass their own. */
  every(ms: number, tick: () => void): () => void;
};

/** About display rate: the view draws each posted frame. */
export const FRAME_MS = 16;
/** The most simulated time one tick may catch up on, in seconds. */
export const MAX_CATCH_UP_S = 0.1;
/**
 * The pull of a grabbed body (R164), in proportion to the mass M of the robot
 * or object it belongs to, so the small arm and the 800 kg one both give a
 * little and neither is flung: a spring of M·ω² with ω = 2π × PULL_HZ,
 * damped at its critical value, and never more than PULL_MAX_G × M × g.
 */
export const PULL_HZ = 2;
export const PULL_MAX_G = 4;
const GRAVITY = 9.81;
/** MuJoCo's joint types (mjtJoint) that have one axis: slide and hinge. */
const AXIS_JOINTS = new Set([2, 3]);
const ROOT = "/vizio-model";

export function createPhysics(post: (m: FromPhysics) => void, deps: PhysicsDeps) {
  let mj: MujocoLike | null = null;
  let model: MjModelLike | null = null;
  let data: MjDataLike | null = null;
  let dt = 0.002;
  /** The robot's joints, then the actuator for each and that joint's qpos address. */
  let joints: readonly ArmJoint[] = ROBOTS[DEFAULT_ROBOT].joints;
  let actuators: number[] = [];
  let qposAdr: number[] = [];
  let targets: number[] | null = null;
  /** Joints set by hand: a number overrides that joint's target. */
  let held: (number | null)[] = [];
  /** What each actuator is told now: it moves toward its target at a servo's speed (R193), not in one jump. */
  let command: (number | null)[] = [];
  let speed = 1;
  let showContacts = false;
  /** The body being pulled, the grabbed point in its frame, where it is pulled to, the mass the pull is scaled by, and the point's last place (for damping). */
  let pull: { body: number; local: number[]; target: number[]; mass: number; last: number[] | null } | null = null;
  let running = false;
  let last = 0;
  let debt = 0;
  let stopClock: (() => void) | null = null;
  let starting: Promise<void> | null = null;
  let dead = false;

  const fail = (e: unknown) => {
    post({ type: "failed", message: e instanceof Error ? e.message : String(e) });
  };

  function freshData() {
    if (!mj || !model) return;
    data?.delete();
    data = new mj.MjData(model);
    // A reset starts where the targets are, not sweeping toward them.
    command = [];
    applyTargets(0);
    mj.mj_forward(model, data);
  }

  /** Sets each actuator's command: `travel` seconds of motion toward its target at SERVO_RATE, or straight there for 0 or a first command. */
  function applyTargets(travel = dt) {
    if (!data) return;
    const ctrl = data.ctrl;
    actuators.forEach((a, i) => {
      const want = held[i] ?? targets?.[i];
      if (a < 0 || typeof want !== "number" || !Number.isFinite(want)) return;
      const now = command[i];
      command[i] = typeof now === "number" && travel > 0 ? slew(now, want, SERVO_RATE, travel) : want;
      ctrl[a] = command[i]!;
    });
  }

  /** The pulled point in the world frame: the body's position plus its rotation of the local point. */
  function pulledPoint(b: number, local: number[]): number[] {
    const p = data!.xpos;
    const q = data!.xquat;
    const [w, x, y, z] = [q[b * 4], q[b * 4 + 1], q[b * 4 + 2], q[b * 4 + 3]];
    const [lx, ly, lz] = local;
    // v + 2w(u × v) + 2u × (u × v), u the quaternion's vector part.
    const cx = y * lz - z * ly, cy = z * lx - x * lz, cz = x * ly - y * lx;
    return [
      p[b * 3] + lx + 2 * (w * cx + y * cz - z * cy),
      p[b * 3 + 1] + ly + 2 * (w * cy + z * cx - x * cz),
      p[b * 3 + 2] + lz + 2 * (w * cz + x * cy - y * cx),
    ];
  }

  /** Sets the spring's force on the pulled body for the coming step. */
  function applyPull() {
    if (!data || !pull) return;
    const { body: b, mass } = pull;
    const at = pulledPoint(b, pull.local);
    const w = 2 * Math.PI * PULL_HZ;
    const v = pull.last ? at.map((x, i) => (x - pull!.last![i]) / dt) : [0, 0, 0];
    pull.last = at;
    let f = at.map((x, i) => mass * w * w * (pull!.target[i] - x) - 2 * mass * w * v[i]);
    const size = Math.hypot(f[0], f[1], f[2]);
    const most = PULL_MAX_G * mass * GRAVITY;
    if (size > most) f = f.map((x) => (x * most) / size);
    const com = data.xipos;
    const r = [at[0] - com[b * 3], at[1] - com[b * 3 + 1], at[2] - com[b * 3 + 2]];
    const out = data.xfrc_applied;
    out[b * 6] = f[0];
    out[b * 6 + 1] = f[1];
    out[b * 6 + 2] = f[2];
    out[b * 6 + 3] = r[1] * f[2] - r[2] * f[1];
    out[b * 6 + 4] = r[2] * f[0] - r[0] * f[2];
    out[b * 6 + 5] = r[0] * f[1] - r[1] * f[0];
  }

  function clearPull() {
    if (data && pull) for (let i = 0; i < 6; i++) data.xfrc_applied[pull.body * 6 + i] = 0;
    pull = null;
  }

  function steps(n: number) {
    if (!mj || !model || !data) return;
    for (let i = 0; i < n; i++) {
      applyTargets();
      applyPull();
      mj.mj_step(model, data);
    }
  }

  function contacts(): Float32Array {
    const n = Math.min(data!.ncon, MAX_CONTACTS);
    const out = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const c = data!.contact.get(i);
      if (!c) continue;
      const p = c.pos;
      out.set([p[0], p[1], p[2]], i * 3);
      c.delete();
    }
    return out;
  }

  function frame() {
    if (!model || !data) return;
    const xpos = Float32Array.from(data.xpos);
    const xquat = Float32Array.from(data.xquat);
    const q = data.qpos;
    const qpos = Float32Array.from(qposAdr, (a) => (a >= 0 ? q[a] : 0));
    post({ type: "frame", time: data.time, xpos, xquat, qpos, ...(showContacts ? { contacts: contacts() } : {}) });
  }

  /** Steps the physics for the wall time since the last tick (capped), then posts a frame. */
  function tick() {
    if (!mj || !model || !data) return;
    const now = deps.clock();
    const elapsed = Math.max(0, (now - last) / 1000);
    last = now;
    if (!running) return;
    // At twice the speed a tick may catch up on twice the time; slow motion keeps the plain cap.
    debt = Math.min(debt + elapsed * speed, MAX_CATCH_UP_S * Math.max(1, speed));
    const n = Math.floor(debt / dt);
    if (!n) return;
    debt -= n * dt;
    steps(n);
    frame();
  }

  async function start(robot: RobotId) {
    joints = ROBOTS[robot].joints;
    // The engine and the model's files arrive together, not one after the other.
    const [engine, { files, main }] = await Promise.all([deps.load(), deps.files(robot)]);
    if (dead) return;
    mj = engine;
    const made = new Set<string>();
    const mkdirs = (path: string) => {
      const parts = path.split("/").slice(0, -1);
      for (let i = 1; i <= parts.length; i++) {
        const dir = parts.slice(0, i).join("/");
        if (!dir || made.has(dir)) continue;
        made.add(dir);
        try {
          engine.FS.mkdir(dir);
        } catch {
          /* already there (a retry in the same worker) */
        }
      }
    };
    for (const [name, content] of Object.entries(files)) {
      const path = `${ROOT}/${name}`;
      mkdirs(path);
      engine.FS.writeFile(path, content);
    }
    model = engine.MjModel.from_xml_path(`${ROOT}/${main}`);
    const opt = model.opt;
    dt = opt.timestep > 0 ? opt.timestep : dt;
    opt.delete();
    const scene = describe(model);
    actuators = joints.map((j) => scene.joints.indexOf(j.name));
    const missing = joints.filter((_, i) => actuators[i] < 0).map((j) => j.name);
    if (missing.length) throw new Error(`the model has no actuator ${missing.join(", ")}`);
    qposAdr = actuators.map((a) => model!.jnt_qposadr[model!.actuator_trnid[a * 2]]);
    scene.jointBodies = actuators.map((a) => model!.jnt_bodyid[model!.actuator_trnid[a * 2]]);
    freshData();
    last = deps.clock();
    debt = 0;
    stopClock = deps.every(FRAME_MS, tick);
    post({ type: "ready", scene });
    frame();
  }

  function handle(msg: ToPhysics) {
    switch (msg.type) {
      case "start":
        if (starting) return;
        starting = start(msg.robot ?? DEFAULT_ROBOT).catch((e) => {
          dispose();
          fail(e);
        });
        return;
      case "targets":
        targets = msg.ctrl.slice(0, joints.length);
        return;
      case "run":
        running = msg.on;
        last = deps.clock();
        debt = 0;
        return;
      case "reset":
        // A fresh MjData has no applied force: the pull, if any, starts again from rest.
        if (pull) pull.last = null;
        freshData();
        frame();
        return;
      case "speed":
        speed = Number.isFinite(msg.factor) ? Math.min(SPEEDS[SPEEDS.length - 1], Math.max(SPEEDS[0], msg.factor)) : 1;
        return;
      case "step":
        if (!data) return;
        steps(Math.max(1, Math.round(FRAME_MS / 1000 / dt)));
        frame();
        return;
      case "hold":
        held = msg.ctrl.slice(0, joints.length).map((x) => (typeof x === "number" && Number.isFinite(x) ? x : null));
        return;
      case "pull": {
        if (!model || !data) return;
        const b = msg.body;
        const ok = (v: unknown): v is number[] => Array.isArray(v) && v.length === 3 && v.every((x) => Number.isFinite(x));
        // The world (body 0) can't be pulled.
        if (!Number.isInteger(b) || b < 1 || b >= model.nbody || !ok(msg.local) || !ok(msg.target)) return;
        if (pull && pull.body === b) {
          pull.target = [...msg.target];
          return;
        }
        clearPull();
        // The mass of the whole robot or object the body belongs to: its ancestor that sits on the world.
        let top = b;
        while (model.body_parentid[top] > 0) top = model.body_parentid[top];
        pull = { body: b, local: [...msg.local], target: [...msg.target], mass: Math.max(model.body_subtreemass[top], 1e-3), last: null };
        return;
      }
      case "release":
        clearPull();
        return;
      case "show":
        showContacts = msg.contacts === true;
        if (data) frame();
        return;
    }
  }

  function dispose() {
    dead = true;
    stopClock?.();
    stopClock = null;
    data?.delete();
    data = null;
    model?.delete();
    model = null;
  }

  return { handle, tick, dispose, ready: () => starting };
}

/** What the view draws: every geom outside the hidden collision group, and the meshes they use. */
export function describe(model: MjModelLike): SceneShape {
  const geoms: GeomShape[] = [];
  const meshes: MeshShape[] = [];
  const meshIndex = new Map<number, number>();
  const triple = (a: Nums, i: number): [number, number, number] => [a[i * 3], a[i * 3 + 1], a[i * 3 + 2]];
  for (let g = 0; g < model.ngeom; g++) {
    const kind = GEOM_KINDS[model.geom_type[g]];
    if (!kind || model.geom_group[g] === HIDDEN_GROUP) continue;
    let mesh: number | null = null;
    if (kind === "mesh") {
      const id = model.geom_dataid[g];
      if (id < 0) continue;
      if (!meshIndex.has(id)) {
        const v0 = model.mesh_vertadr[id] * 3;
        const f0 = model.mesh_faceadr[id] * 3;
        meshIndex.set(id, meshes.length);
        meshes.push({
          vertices: Float32Array.from({ length: model.mesh_vertnum[id] * 3 }, (_, i) => model.mesh_vert[v0 + i]),
          faces: Uint32Array.from({ length: model.mesh_facenum[id] * 3 }, (_, i) => model.mesh_face[f0 + i]),
        });
      }
      mesh = meshIndex.get(id)!;
    }
    const mat = model.geom_matid[g];
    const rgbaFrom = mat >= 0 ? model.mat_rgba : model.geom_rgba;
    const at = (mat >= 0 ? mat : g) * 4;
    geoms.push({
      body: model.geom_bodyid[g],
      kind,
      size: triple(model.geom_size, g),
      pos: triple(model.geom_pos, g),
      quat: [model.geom_quat[g * 4], model.geom_quat[g * 4 + 1], model.geom_quat[g * 4 + 2], model.geom_quat[g * 4 + 3]],
      rgba: [rgbaFrom[at], rgbaFrom[at + 1], rgbaFrom[at + 2], rgbaFrom[at + 3]],
      mesh,
    });
  }
  const joints: string[] = [];
  for (let a = 0; a < model.nu; a++) {
    const acc = model.actuator(a);
    joints.push(acc.name);
    acc.delete();
  }
  const axes: JointAxis[] = [];
  for (let j = 0; j < model.njnt; j++)
    if (AXIS_JOINTS.has(model.jnt_type[j])) axes.push({ body: model.jnt_bodyid[j], pos: triple(model.jnt_pos, j), axis: triple(model.jnt_axis, j) });
  const movable = Array.from({ length: model.nbody }, (_, b) => b > 0 && model.body_weldid[b] !== 0);
  const parents = Array.from({ length: model.nbody }, (_, b) => model.body_parentid[b]);
  return { bodies: model.nbody, geoms, meshes, joints, axes, jointBodies: [], movable, parents };
}

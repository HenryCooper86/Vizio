// @vitest-environment node
// The physics worker's logic with the real MuJoCo (its wasm runs in node) and
// the shipped model, on a fake clock; and its failures with a stand-in.

import loadMujoco from "@mujoco/mujoco";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ARM_JOINTS, stepsToJoint } from "./arm";
import { createPhysics, FRAME_MS, MAX_CATCH_UP_S, type MujocoLike, type PhysicsDeps } from "./physics";
import { HIDDEN_GROUP, type FromPhysics } from "./protocol";

const MODEL = join(__dirname, "model");

function modelFiles() {
  const files: Record<string, string | Uint8Array> = {
    "so_arm100.xml": readFileSync(join(MODEL, "so_arm100.xml"), "utf8"),
    "vizio_scene.xml": readFileSync(join(MODEL, "vizio_scene.xml"), "utf8"),
  };
  for (const f of readdirSync(join(MODEL, "assets"))) files[`assets/${f}`] = new Uint8Array(readFileSync(join(MODEL, "assets", f)));
  return { files, main: "vizio_scene.xml" };
}

let engine: Promise<MujocoLike> | null = null;
const real = () => (engine ??= loadMujoco() as unknown as Promise<MujocoLike>);

function harness(deps: Partial<PhysicsDeps> = {}) {
  const out: FromPhysics[] = [];
  let now = 1000;
  let ticker: (() => void) | null = null;
  const physics = createPhysics((m) => out.push(m), {
    load: real,
    files: async () => modelFiles(),
    clock: () => now,
    every: (_ms, tick) => {
      ticker = tick;
      return () => (ticker = null);
    },
    ...deps,
  });
  return {
    out,
    physics,
    /** Advances the clock by `ms`, ticking every FRAME_MS as the worker's interval would. */
    advance(ms: number, step = FRAME_MS) {
      for (let t = 0; t < ms; t += step) {
        now += step;
        ticker?.();
      }
    },
    jump(ms: number) {
      now += ms;
      ticker?.();
    },
    frames: () => out.filter((m): m is Extract<FromPhysics, { type: "frame" }> => m.type === "frame"),
    get ticking() {
      return ticker !== null;
    },
  };
}

let open: ReturnType<typeof harness>[] = [];
afterEach(() => {
  for (const h of open) h.physics.dispose();
  open = [];
});
const started = async (deps: Partial<PhysicsDeps> = {}) => {
  const h = harness(deps);
  open.push(h);
  h.physics.handle({ type: "start" });
  await h.physics.ready();
  return h;
};

describe("the physics worker's logic, with the real MuJoCo", () => {
  it("loads the model and describes what to draw: the arm's actuators in bus-ID order, no collision-only geoms", async () => {
    const h = await started();
    const ready = h.out.find((m) => m.type === "ready");
    expect(ready?.type).toBe("ready");
    if (ready?.type !== "ready") return;
    expect(ready.scene.joints).toEqual(ARM_JOINTS.map((j) => j.name));
    expect(ready.scene.bodies).toBe(9); // world, the arm's seven, the cube
    expect(ready.scene.geoms.some((g) => g.kind === "plane")).toBe(true);
    expect(ready.scene.geoms.filter((g) => g.kind === "box")).toHaveLength(1); // the cube; the finger pads are collision-only
    expect(ready.scene.meshes.length).toBeGreaterThan(10);
    for (const mesh of ready.scene.meshes) {
      expect(mesh.vertices.length % 3).toBe(0);
      expect(mesh.faces.length % 3).toBe(0);
      expect(Math.max(...mesh.faces)).toBeLessThan(mesh.vertices.length / 3);
    }
    expect(HIDDEN_GROUP).toBe(3);
    // A first frame comes with ready, before any stepping.
    expect(h.frames()).toHaveLength(1);
  });

  it("holds still until told to run, then steps in real time toward the targets", async () => {
    const h = await started();
    const targets = ARM_JOINTS.map((j) => stepsToJoint(2048, j));
    targets[0] = 1.0; // shoulder pan
    h.physics.handle({ type: "targets", ctrl: targets });
    h.advance(500);
    expect(h.frames()).toHaveLength(1);
    h.physics.handle({ type: "run", on: true });
    h.advance(3000);
    const last = h.frames().at(-1)!;
    expect(last.time).toBeGreaterThan(2.9);
    expect(last.time).toBeLessThan(3.1);
    expect(last.qpos[0]).toBeCloseTo(1.0, 1);
    expect(last.qpos[1]).toBeCloseTo(targets[1], 1);
    expect(last.qpos[2]).toBeCloseTo(targets[2], 1);
    expect(last.xpos).toHaveLength(9 * 3);
    expect(last.xquat).toHaveLength(9 * 4);
  });

  it("a joint turns toward a new target at a servo's speed, not in one jump (R193)", async () => {
    const h = await started();
    const mid = ARM_JOINTS.map((j) => stepsToJoint(2048, j));
    h.physics.handle({ type: "targets", ctrl: mid });
    h.physics.handle({ type: "run", on: true });
    h.advance(1000);
    // The shoulder pan is told to go 1.4 rad: at 270°/s (4.7 rad/s) the command takes 0.3 s to arrive.
    const far = [...mid];
    far[0] = 1.4;
    h.physics.handle({ type: "targets", ctrl: far });
    h.advance(100);
    const early = h.frames().at(-1)!.qpos[0];
    expect(early).toBeGreaterThan(0.02);
    expect(early).toBeLessThan(0.8);
    h.advance(2000);
    expect(h.frames().at(-1)!.qpos[0]).toBeCloseTo(1.4, 1);
  });

  it("catches up on at most MAX_CATCH_UP_S of a long gap", async () => {
    const h = await started();
    h.physics.handle({ type: "run", on: true });
    h.jump(10_000);
    const last = h.frames().at(-1)!;
    expect(last.time).toBeLessThanOrEqual(MAX_CATCH_UP_S + 1e-9);
    expect(last.time).toBeGreaterThan(MAX_CATCH_UP_S - 0.01);
  });

  it("reset starts over with a fresh MjData: time zero and the arm back at its start", async () => {
    const h = await started();
    h.physics.handle({ type: "targets", ctrl: [1, -1, 1, 0.5, 0.5, 0.5] });
    h.physics.handle({ type: "run", on: true });
    h.advance(1000);
    expect(h.frames().at(-1)!.time).toBeGreaterThan(0.9);
    h.physics.handle({ type: "reset" });
    const after = h.frames().at(-1)!;
    expect(after.time).toBe(0);
    expect([...after.qpos]).toEqual([0, 0, 0, 0, 0, 0]);
  });

  it("the scene names every joint's axis and the body each of the arm's joints turns (R164)", async () => {
    const h = await started();
    const ready = h.out.find((m) => m.type === "ready");
    if (ready?.type !== "ready") throw new Error("not ready");
    // The arm's six hinges; the cube's free joint has no single axis.
    expect(ready.scene.axes).toHaveLength(6);
    for (const a of ready.scene.axes) expect(Math.hypot(...a.axis)).toBeCloseTo(1, 5);
    expect(ready.scene.jointBodies).toHaveLength(6);
    expect(new Set(ready.scene.jointBodies).size).toBe(6);
    expect(ready.scene.axes.map((a) => a.body)).toEqual(ready.scene.jointBodies);
  });

  it("speed: half speed simulates half the time, double speed twice; out-of-range is clamped", async () => {
    const h = await started();
    h.physics.handle({ type: "run", on: true });
    h.physics.handle({ type: "speed", factor: 0.5 });
    h.advance(1000);
    expect(h.frames().at(-1)!.time).toBeCloseTo(0.5, 1);
    h.physics.handle({ type: "speed", factor: 2 });
    h.advance(1000);
    expect(h.frames().at(-1)!.time).toBeCloseTo(2.5, 1);
    h.physics.handle({ type: "speed", factor: 1000 });
    h.advance(1000);
    expect(h.frames().at(-1)!.time).toBeCloseTo(4.5, 1);
    h.physics.handle({ type: "speed", factor: 0 });
    h.advance(1000);
    expect(h.frames().at(-1)!.time).toBeCloseTo(4.6, 1);
  });

  it("step: one display frame of simulated time while held still, and a frame posted", async () => {
    const h = await started();
    const before = h.frames().length;
    h.physics.handle({ type: "step" });
    expect(h.frames()).toHaveLength(before + 1);
    expect(h.frames().at(-1)!.time).toBeCloseTo(FRAME_MS / 1000, 3);
    h.advance(500);
    expect(h.frames()).toHaveLength(before + 1);
  });

  it("hold: a joint set by hand goes there whatever its target, and null gives it back to the target", async () => {
    const h = await started();
    const targets = ARM_JOINTS.map((j) => stepsToJoint(2048, j));
    h.physics.handle({ type: "targets", ctrl: targets });
    h.physics.handle({ type: "hold", ctrl: [1.2, null, null, null, null, null] });
    h.physics.handle({ type: "run", on: true });
    h.advance(3000);
    expect(h.frames().at(-1)!.qpos[0]).toBeCloseTo(1.2, 1);
    expect(h.frames().at(-1)!.qpos[2]).toBeCloseTo(targets[2], 1);
    // A new target doesn't move a held joint.
    h.physics.handle({ type: "targets", ctrl: targets.map((t, i) => (i === 0 ? -1 : t)) });
    h.advance(2000);
    expect(h.frames().at(-1)!.qpos[0]).toBeCloseTo(1.2, 1);
    h.physics.handle({ type: "hold", ctrl: [null, null, null, null, null, null] });
    h.advance(3000);
    expect(h.frames().at(-1)!.qpos[0]).toBeCloseTo(-1, 1);
  });

  it("pull: a spring on the cube lifts it toward the target, and letting go drops it", async () => {
    const h = await started();
    const cube = 8; // the last body: the cube
    const z = () => h.frames().at(-1)!.xpos[cube * 3 + 2];
    h.physics.handle({ type: "run", on: true });
    h.advance(500);
    const rest = z();
    const at = [...h.frames().at(-1)!.xpos.slice(cube * 3, cube * 3 + 3)];
    h.physics.handle({ type: "pull", body: cube, local: [0, 0, 0], target: [at[0], at[1], rest + 0.15] });
    h.advance(2000);
    // Its weight stretches the spring a little: g / ω² = 6 cm below the target at 2 Hz.
    expect(z()).toBeGreaterThan(rest + 0.07);
    expect(z()).toBeLessThan(rest + 0.15);
    h.physics.handle({ type: "release" });
    h.advance(1500);
    expect(z()).toBeCloseTo(rest, 2);
  });

  it("pull: the arm gives to a pull on its tip and comes back, and the world can't be pulled", async () => {
    const h = await started();
    const ready = h.out.find((m) => m.type === "ready");
    if (ready?.type !== "ready") throw new Error("not ready");
    const tip = ready.scene.jointBodies[4];
    h.physics.handle({ type: "targets", ctrl: ARM_JOINTS.map((j) => stepsToJoint(2048, j)) });
    h.physics.handle({ type: "run", on: true });
    h.advance(2000);
    const pose = () => [...h.frames().at(-1)!.qpos];
    const before = pose();
    const p = [...h.frames().at(-1)!.xpos.slice(tip * 3, tip * 3 + 3)];
    h.physics.handle({ type: "pull", body: tip, local: [0, 0, 0], target: [p[0], p[1] + 0.3, p[2]] });
    h.advance(1500);
    const moved = Math.max(...pose().map((q, i) => Math.abs(q - before[i])));
    expect(moved).toBeGreaterThan(0.02);
    expect(pose().every(Number.isFinite)).toBe(true);
    h.physics.handle({ type: "release" });
    h.advance(3000);
    pose().forEach((q, i) => expect(q).toBeCloseTo(before[i], 1));
    // Nonsense is ignored.
    h.physics.handle({ type: "pull", body: 0, local: [0, 0, 0], target: [1, 1, 1] });
    h.physics.handle({ type: "pull", body: 99, local: [0, 0, 0], target: [1, 1, 1] });
    h.physics.handle({ type: "pull", body: tip, local: [0, 0, NaN], target: [1, 1, 1] });
    h.advance(500);
    pose().forEach((q, i) => expect(q).toBeCloseTo(before[i], 1));
  });

  it("show: frames carry the contact points only when asked, and the cube resting on the floor has some", async () => {
    const h = await started();
    h.physics.handle({ type: "run", on: true });
    h.advance(500);
    expect(h.frames().at(-1)!.contacts).toBeUndefined();
    h.physics.handle({ type: "show", contacts: true });
    const f = h.frames().at(-1)!;
    expect(f.contacts!.length % 3).toBe(0);
    expect(f.contacts!.length).toBeGreaterThanOrEqual(3);
    // On the floor: z about 0.
    expect(Math.abs(f.contacts![2])).toBeLessThan(0.01);
    h.physics.handle({ type: "show", contacts: false });
    expect(h.frames().at(-1)!.contacts).toBeUndefined();
  });

  it("dispose stops the clock", async () => {
    const h = await started();
    expect(h.ticking).toBe(true);
    h.physics.dispose();
    expect(h.ticking).toBe(false);
  });
});

describe("the physics worker's failures", () => {
  it("an engine that won't load is reported, not thrown", async () => {
    const h = harness({ load: () => Promise.reject(new Error("no wasm here")) });
    h.physics.handle({ type: "start" });
    await h.physics.ready();
    expect(h.out).toEqual([{ type: "failed", message: "no wasm here" }]);
  });

  it("a model without the arm's actuators is reported", async () => {
    const h = harness({
      files: async () => ({ files: { "m.xml": "<mujoco><worldbody><body><freejoint/><geom size='0.1'/></body></worldbody></mujoco>" }, main: "m.xml" }),
    });
    h.physics.handle({ type: "start" });
    await h.physics.ready();
    expect(h.out.at(-1)).toEqual({ type: "failed", message: expect.stringContaining("no actuator Rotation") });
    expect(h.ticking).toBe(false);
  });

  it("messages before the model is loaded are kept or ignored, never thrown", () => {
    const h = harness({ load: () => new Promise(() => {}) });
    expect(() => {
      h.physics.handle({ type: "targets", ctrl: [0, 0, 0, 0, 0, 0] });
      h.physics.handle({ type: "run", on: true });
      h.physics.handle({ type: "reset" });
      h.physics.handle({ type: "speed", factor: 2 });
      h.physics.handle({ type: "step" });
      h.physics.handle({ type: "hold", ctrl: [1, null] });
      h.physics.handle({ type: "pull", body: 1, local: [0, 0, 0], target: [0, 0, 1] });
      h.physics.handle({ type: "release" });
      h.physics.handle({ type: "show", contacts: true });
      h.physics.tick();
    }).not.toThrow();
    expect(h.out).toEqual([]);
  });
});

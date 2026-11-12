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
      h.physics.tick();
    }).not.toThrow();
    expect(h.out).toEqual([]);
  });
});

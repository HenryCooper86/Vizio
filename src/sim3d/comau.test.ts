// @vitest-environment node
// The second robot (rulings R158): the Comau N-220-27 model made from Comau's
// USD package loads in the real MuJoCo, its joints and limits are the file's,
// every axis follows its target and stays there, and nothing blows up.

import loadMujoco from "@mujoco/mujoco";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ARM_JOINTS, COMAU_JOINTS, DEFAULT_ROBOT, MID_STEPS, ROBOTS, ROBOT_IDS, isRobotId, jointTargets, stepsToJoint } from "./arm";
import { createPhysics, FRAME_MS, type MujocoLike } from "./physics";
import type { FromPhysics } from "./protocol";
import { addPart, setSetting } from "../design/commands";
import { newDesign } from "../design/schema";
import type { SimVisual } from "../sim/types";

const MODEL = join(__dirname, "model-comau");
/** Axis 1's angle that sweeps the forearm through where the crate stands (35° round), and past it. */
const PUSH = 0.9;
const xml = readFileSync(join(MODEL, "comau_n220.xml"), "utf8");

function modelFiles() {
  const files: Record<string, string | Uint8Array> = { "comau_n220.xml": xml, "comau_scene.xml": readFileSync(join(MODEL, "comau_scene.xml"), "utf8") };
  for (const f of readdirSync(join(MODEL, "assets"))) files[`assets/${f}`] = new Uint8Array(readFileSync(join(MODEL, "assets", f)));
  return { files, main: "comau_scene.xml" };
}

let engine: Promise<MujocoLike> | null = null;
let open: { dispose(): void }[] = [];
afterEach(() => {
  for (const p of open) p.dispose();
  open = [];
});

async function started() {
  const out: FromPhysics[] = [];
  let now = 1000;
  let ticker: (() => void) | null = null;
  const asked: string[] = [];
  const physics = createPhysics((m) => out.push(m), {
    load: () => (engine ??= loadMujoco() as unknown as Promise<MujocoLike>),
    files: async (robot) => {
      asked.push(robot);
      return modelFiles();
    },
    clock: () => now,
    every: (_ms, tick) => {
      ticker = tick;
      return () => (ticker = null);
    },
  });
  open.push(physics);
  physics.handle({ type: "start", robot: "comau-n220" });
  await physics.ready();
  const frames = () => out.filter((m): m is Extract<FromPhysics, { type: "frame" }> => m.type === "frame");
  return {
    out,
    asked,
    physics,
    frames,
    advance(ms: number) {
      for (let t = 0; t < ms; t += FRAME_MS) {
        now += FRAME_MS;
        ticker?.();
      }
    },
    q: () => Array.from(frames().at(-1)!.qpos),
  };
}

describe("the robots", () => {
  it("are sixteen, the SO-ARM100 first and the default, then Menagerie's, the Comau, the SimReady four (R168) and seven more (R172)", () => {
    expect(ROBOT_IDS).toEqual(["so-arm100", "so-101", "low-cost-arm", "unitree-go2", "comau-n220", "franka-fr3", "fanuc-crx10ia", "comau-s18", "asimov-1", "deep-lite3", "deep-x30", "deep-m20", "franka-fr3-duo", "fanuc-crx5ia", "fanuc-crx20ial", "agibot-g2"]);
    expect(DEFAULT_ROBOT).toBe("so-arm100");
    expect(ROBOTS["so-arm100"].joints).toBe(ARM_JOINTS);
    expect(isRobotId("comau-n220")).toBe(true);
    expect(isRobotId("toString")).toBe(false);
    expect(isRobotId(3)).toBe(false);
  });

  it("the Comau's joints and limits are the model file's, axis n on bus ID n", () => {
    for (const j of COMAU_JOINTS) {
      const m = new RegExp(`<joint name="${j.name}"[^>]* range="(-?[\\d.]+) (-?[\\d.]+)"`).exec(xml);
      expect(m, j.name).not.toBeNull();
      expect([Number(m![1]), Number(m![2])], j.name).toEqual([...j.range]);
      expect(j.name).toBe(`joint_${j.id}`);
      // Zero is inside every axis's travel, with room both ways.
      expect(j.range[0]).toBeLessThan(-1);
      expect(j.range[1]).toBeGreaterThan(1);
    }
    expect([...xml.matchAll(/<position name="(joint_\d)"/g)].map((m) => m[1])).toEqual(COMAU_JOINTS.map((j) => j.name));
  });

  it("a servo's middle is the Comau's zero, and its travel is clamped to the axis's limits", () => {
    for (const j of COMAU_JOINTS) expect(stepsToJoint(MID_STEPS, j, "zero")).toBe(0);
    const j2 = COMAU_JOINTS[1];
    expect(stepsToJoint(MID_STEPS + 512, j2, "zero")).toBeCloseTo(Math.PI / 4, 6);
    expect(stepsToJoint(4095, j2, "zero")).toBe(j2.range[1]);
    expect(stepsToJoint(0, j2, "zero")).toBe(j2.range[0]);
    // The SO-ARM100 keeps its own rule: the middle of each range.
    expect(stepsToJoint(MID_STEPS, ARM_JOINTS[1])).toBeCloseTo((ARM_JOINTS[1].range[0] + ARM_JOINTS[1].range[1]) / 2, 9);
  });

  it("the same servo positions give each robot its own targets", () => {
    let d = newDesign("Arm");
    const visuals = new Map<string, SimVisual>();
    for (let id = 1; id <= 6; id++) {
      const r = addPart(d, "sts3215", { x: id * 300, y: 0 });
      d = setSetting(r.design, r.partId!, "id", id);
      visuals.set(r.partId!, { kind: "busServo", id, angle: id === 3 ? 225 : 180 });
    }
    const comau = jointTargets(d, visuals, ROBOTS["comau-n220"]);
    expect(comau.map((x) => Number(x.toFixed(4)))).toEqual([0, 0, 0.7854, 0, 0, 0]);
    const so = jointTargets(d, visuals);
    expect(so[2]).toBeCloseTo((ARM_JOINTS[2].range[0] + ARM_JOINTS[2].range[1]) / 2 + Math.PI / 4, 4);
  });
});

describe("the shipped Comau model", () => {
  it("says whose it is and what was changed, and stays small enough to ship", () => {
    expect(xml).toContain("https://huggingface.co/datasets/Comau/N220-27");
    expect(xml).toContain("CC BY 4.0");
    expect(xml).toMatch(/they are not Comau's drive\s+data/);
    expect(readFileSync(join(MODEL, "LICENSE"), "utf8")).toContain("Attribution 4.0 International");
    const assets = readdirSync(join(MODEL, "assets"));
    const bytes = assets.reduce((n, f) => n + statSync(join(MODEL, "assets", f)).size, 0);
    expect(assets.length).toBe(12);
    expect(bytes).toBeLessThan(3_200_000);
    for (const f of assets) expect(readFileSync(join(MODEL, "assets", f)).subarray(0, 47).toString()).toBe("Comau N-220-27, CC BY 4.0, simplified for Vizio");
  });

  it("loads in MuJoCo: the world, seven links and the crate, six actuators in axis order, the meshes, and it asks for the Comau's files", async () => {
    const h = await started();
    const ready = h.out.find((m) => m.type === "ready");
    if (ready?.type !== "ready") throw new Error(JSON.stringify(h.out[0]));
    expect(h.asked).toEqual(["comau-n220"]);
    expect(ready.scene.joints).toEqual(COMAU_JOINTS.map((j) => j.name));
    expect(ready.scene.bodies).toBe(9); // world, the seven links, the crate
    expect(ready.scene.geoms.filter((g) => g.kind === "box")).toHaveLength(2); // the stand and the crate
    expect(ready.scene.meshes).toHaveLength(12);
    expect(ready.scene.geoms.filter((g) => g.kind === "mesh")).toHaveLength(12);
    // The flange stands about 2.1 m up and 1.85 m out, as in Comau's stage.
    const f = h.frames()[0];
    expect(f.xpos[7 * 3]).toBeCloseTo(1.849, 2);
    expect(f.xpos[7 * 3 + 2]).toBeCloseTo(2.108, 2);
  });

  it("holds its zero pose against gravity", async () => {
    const h = await started();
    h.physics.handle({ type: "targets", ctrl: [0, 0, 0, 0, 0, 0] });
    h.physics.handle({ type: "run", on: true });
    h.advance(3000);
    for (const q of h.q()) expect(Math.abs(q)).toBeLessThan(0.01);
  });

  it("every axis reaches its target and settles there, with nothing running away", async () => {
    const h = await started();
    const targets = [1.0, -0.6, 0.8, -1.2, 0.9, 2.0];
    h.physics.handle({ type: "targets", ctrl: targets });
    h.physics.handle({ type: "run", on: true });
    h.advance(6000);
    const after = h.q();
    targets.forEach((t, i) => expect(after[i], COMAU_JOINTS[i].name).toBeCloseTo(t, 1));
    for (const f of h.frames()) for (const x of f.xpos) expect(Number.isFinite(x) && Math.abs(x) < 10).toBe(true);
    // Settled: another second moves nothing.
    h.advance(1000);
    h.q().forEach((q, i) => expect(Math.abs(q - after[i]), COMAU_JOINTS[i].name).toBeLessThan(0.005));
  });

  it("a target past an axis's limit stops at the limit", async () => {
    const h = await started();
    h.physics.handle({ type: "targets", ctrl: [0, 3, 0, 0, 0, 0] });
    h.physics.handle({ type: "run", on: true });
    h.advance(6000);
    expect(h.q()[1]).toBeLessThan(COMAU_JOINTS[1].range[1] + 0.02);
    expect(h.q()[1]).toBeGreaterThan(COMAU_JOINTS[1].range[1] - 0.1);
  });
});

describe("the crate", () => {
  /** The crate's position (body 8) in the latest frame. */
  const crate = (h: Awaited<ReturnType<typeof started>>) => Array.from(h.frames().at(-1)!.xpos.slice(8 * 3, 8 * 3 + 3));

  it("sits still on its stand while the arm holds its zero pose: nothing touches it", async () => {
    const h = await started();
    h.physics.handle({ type: "targets", ctrl: [0, 0, 0, 0, 0, 0] });
    h.physics.handle({ type: "run", on: true });
    h.advance(3000);
    const [x, y, z] = crate(h);
    expect(x).toBeCloseTo(1.23, 2);
    expect(y).toBeCloseTo(-0.86, 2);
    expect(z).toBeCloseTo(1.95, 2);
  });

  it("is pushed off its stand when axis 1 turns the forearm into it, and lands on the floor", async () => {
    const h = await started();
    h.physics.handle({ type: "targets", ctrl: [PUSH, 0, 0, 0, 0, 0] });
    h.physics.handle({ type: "run", on: true });
    h.advance(8000);
    const [x, y, z] = crate(h);
    expect(Math.hypot(x - 1.23, y + 0.86)).toBeGreaterThan(0.3); // moved off the stand's top
    expect(z).toBeLessThan(0.5); // down on the floor
    expect(z).toBeGreaterThan(0.15); // on it, not through it
    // The arm got where it was sent: a 20 kg crate does not stop it.
    expect(h.q()[0]).toBeCloseTo(PUSH, 1);
    for (const f of h.frames()) for (const v of f.xpos) expect(Number.isFinite(v) && Math.abs(v) < 20).toBe(true);
  });

  it("turning the other way leaves it alone, and Reset puts it back", async () => {
    const h = await started();
    h.physics.handle({ type: "targets", ctrl: [-PUSH, 0, 0, 0, 0, 0] });
    h.physics.handle({ type: "run", on: true });
    h.advance(5000);
    expect(crate(h)[2]).toBeCloseTo(1.95, 2);
    h.physics.handle({ type: "targets", ctrl: [PUSH, 0, 0, 0, 0, 0] });
    h.advance(8000);
    expect(crate(h)[2]).toBeLessThan(0.5);
    h.physics.handle({ type: "reset" });
    expect(crate(h)[2]).toBeCloseTo(1.95, 2);
  });

  it("the links still do not collide with one another: folding the arm on itself runs away from nothing", async () => {
    const h = await started();
    h.physics.handle({ type: "targets", ctrl: [0, -1.3, -2.9, 0, 2.1, 0] });
    h.physics.handle({ type: "run", on: true });
    h.advance(6000);
    expect(h.q()[1]).toBeCloseTo(-1.3, 1);
    expect(h.q()[2]).toBeCloseTo(-2.9, 1);
  });
});

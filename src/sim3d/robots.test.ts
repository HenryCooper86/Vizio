// @vitest-environment node
// The Menagerie robots added in R162 (SO-101, Low-Cost Robot Arm, Unitree Go2)
// and the SimReady ones of R168: each shipped model loads in the real MuJoCo, has the
// actuators arm.ts names with the ranges arm.ts gives, holds the pose a
// design's servos ask for, follows a servo, and stays small enough to serve.

import loadMujoco from "@mujoco/mujoco";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { esp32BusArm } from "../examples/esp32BusArm";
import type { SimVisual } from "../sim/types";
import { MAX_JOINT_ID, ROBOTS, armIn, jointTargets, stepsToJoint, type RobotId } from "./arm";
import { createPhysics, FRAME_MS, type MujocoLike } from "./physics";
import type { FromPhysics } from "./protocol";

const MODELS: Partial<Record<RobotId, { dir: string; xml: string; scene: string }>> = {
  "so-101": { dir: "model-so101", xml: "so101.xml", scene: "so101_scene.xml" },
  "low-cost-arm": { dir: "model-lowcost", xml: "low_cost_robot_arm.xml", scene: "lowcost_scene.xml" },
  "unitree-go2": { dir: "model-go2", xml: "go2.xml", scene: "go2_scene.xml" },
  // From their makers' SimReady USD packages (R168).
  "franka-fr3": { dir: "model-fr3", xml: "fr3v2_1.xml", scene: "fr3v2_1_scene.xml" },
  "fanuc-crx10ia": { dir: "model-crx10ia", xml: "crx10ia.xml", scene: "crx10ia_scene.xml" },
  "comau-s18": { dir: "model-s18", xml: "comau_s18.xml", scene: "comau_s18_scene.xml" },
  "asimov-1": { dir: "model-asimov", xml: "asimov_1.xml", scene: "asimov_1_scene.xml" },
  // R172: DEEP Robotics' quadrupeds, the FR3 Duo, two more CRX sizes, AgiBot's G2.
  "deep-lite3": { dir: "model-lite3", xml: "lite3.xml", scene: "lite3_scene.xml" },
  "deep-x30": { dir: "model-x30", xml: "x30.xml", scene: "x30_scene.xml" },
  "deep-m20": { dir: "model-m20", xml: "m20.xml", scene: "m20_scene.xml" },
  "franka-fr3-duo": { dir: "model-fr3duo", xml: "fr3_duo.xml", scene: "fr3_duo_scene.xml" },
  "fanuc-crx5ia": { dir: "model-crx5ia", xml: "crx5ia.xml", scene: "crx5ia_scene.xml" },
  "fanuc-crx20ial": { dir: "model-crx20ial", xml: "crx20ia_l.xml", scene: "crx20ia_l_scene.xml" },
  "agibot-g2": { dir: "model-g2", xml: "g2_omnipicker.xml", scene: "g2_omnipicker_scene.xml" },
};
/** The dense models allowed more than 4 MB of meshes (R172): each is fetched only when picked. */
const BIG: Partial<Record<RobotId, number>> = { "deep-lite3": 8e6, "deep-x30": 8e6, "franka-fr3-duo": 8e6, "agibot-g2": 8e6 };
const NEW = Object.keys(MODELS) as RobotId[];

function walk(dir: string, prefix = ""): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name), `${prefix}${e.name}/`) : [`${prefix}${e.name}`]));
}
function modelFiles(robot: RobotId) {
  const m = MODELS[robot]!;
  const root = join(__dirname, m.dir);
  const files: Record<string, string | Uint8Array> = { [m.xml]: readFileSync(join(root, m.xml), "utf8"), [m.scene]: readFileSync(join(root, m.scene), "utf8") };
  for (const f of walk(join(root, "assets"))) files[`assets/${f}`] = new Uint8Array(readFileSync(join(root, "assets", f)));
  return { files, main: m.scene };
}

let engine: Promise<MujocoLike> | null = null;
let open: { dispose(): void }[] = [];
afterEach(() => {
  for (const p of open) p.dispose();
  open = [];
});

async function started(robot: RobotId) {
  const out: FromPhysics[] = [];
  let now = 1000;
  let ticker: (() => void) | null = null;
  const physics = createPhysics((m) => out.push(m), {
    load: () => (engine ??= loadMujoco() as unknown as Promise<MujocoLike>),
    files: async (r) => modelFiles(r),
    clock: () => now,
    every: (_ms, tick) => {
      ticker = tick;
      return () => (ticker = null);
    },
  });
  open.push(physics);
  physics.handle({ type: "start", robot });
  await physics.ready();
  const frames = () => out.filter((m): m is Extract<FromPhysics, { type: "frame" }> => m.type === "frame");
  return {
    out,
    physics,
    advance(ms: number) {
      for (let t = 0; t < ms; t += FRAME_MS) {
        now += FRAME_MS;
        ticker?.();
      }
    },
    q: () => Array.from(frames().at(-1)!.qpos),
  };
}

describe("the Menagerie robots", () => {
  it("the Go2 has twelve joints, the arms six; the highest ID is the Asimov 1's 25; the Robotis OP3 is gone (R171)", () => {
    expect(Object.keys(ROBOTS)).not.toContain("robotis-op3");
    expect(ROBOTS["unitree-go2"].joints.map((j) => j.name)).toEqual(["FL", "FR", "RL", "RR"].flatMap((l) => ["hip", "thigh", "calf"].map((p) => `${l}_${p}`)));
    expect(ROBOTS["so-101"].joints).toHaveLength(6);
    expect(ROBOTS["low-cost-arm"].joints).toHaveLength(6);
    // The Asimov 1's 25 (R168): its robot schema's order, legs, waist, left arm, neck, right arm.
    expect(MAX_JOINT_ID).toBe(25);
    expect(ROBOTS["asimov-1"].joints.map((j) => j.id)).toEqual(Array.from({ length: 25 }, (_, i) => i + 1));
    expect(ROBOTS["franka-fr3"].joints).toHaveLength(7);
    for (const id of ["fanuc-crx10ia", "comau-s18"] as const) expect(ROBOTS[id].joints).toHaveLength(6);
  });

  it("gives the SimReady robots their packages' home angles, written in each MJCF's keyframe (R168)", () => {
    for (const id of ["franka-fr3", "fanuc-crx10ia", "comau-s18", "asimov-1", "franka-fr3-duo", "fanuc-crx5ia", "fanuc-crx20ial", "agibot-g2"] as const) {
      const m = MODELS[id]!;
      const xml = readFileSync(join(__dirname, m.dir, m.xml), "utf8");
      const homes = /<key name="home" qpos="([^"]+)"/.exec(xml)![1].split(" ").map(Number);
      expect(homes, id).toHaveLength(ROBOTS[id].joints.length);
      ROBOTS[id].joints.forEach((j, i) => expect(j.home ?? 0, `${id} ${j.name}`).toBeCloseTo(homes[i], 5));
      expect(ROBOTS[id].middle).toBe("home");
    }
    // The FR3's is its ready pose, not zero.
    expect(ROBOTS["franka-fr3"].joints.map((j) => j.home ?? 0)).toEqual([0, -0.785398, 0, -2.35619, 0, 1.5708, 0.785398]);
  });

  it("the six-servo arm example drives six joints of each, and the rest of the Asimov 1 and the Go2 are named as missing", () => {
    const d = esp32BusArm();
    for (const id of ["so-101", "low-cost-arm"] as const) expect(armIn(d, ROBOTS[id])).toMatchObject({ kind: "arm", missing: [], shared: [], hobby: false });
    expect(armIn(d, ROBOTS["asimov-1"])).toMatchObject({ kind: "arm", missing: Array.from({ length: 19 }, (_, i) => i + 7) });
    expect(armIn(d, ROBOTS["unitree-go2"])).toMatchObject({ kind: "arm", missing: [7, 8, 9, 10, 11, 12] });
  });

  for (const robot of NEW) {
    describe(robot, () => {
      it("loads in MuJoCo with every actuator arm.ts names, its range the file's, and something to draw", async () => {
        const h = await started(robot);
        const ready = h.out.find((m) => m.type === "ready");
        expect(h.out.find((m) => m.type === "failed")).toBeUndefined();
        if (ready?.type !== "ready") throw new Error("not ready");
        for (const j of ROBOTS[robot].joints) expect(ready.scene.joints, j.name).toContain(j.name);
        expect(ready.scene.joints).toHaveLength(ROBOTS[robot].joints.length);
        expect(ready.scene.meshes.length).toBeGreaterThan(5);
        // Every range arm.ts gives is written in the shipped MJCF.
        const xml = readFileSync(join(__dirname, MODELS[robot]!.dir, MODELS[robot]!.xml), "utf8");
        for (const j of ROBOTS[robot].joints) for (const n of j.range) expect(xml, `${j.name} ${n}`).toContain(String(Math.abs(n)));
        // Grab (R167): every body a joint turns can be pulled; the world can't, nor what is welded to it.
        expect(ready.scene.movable).toHaveLength(ready.scene.bodies);
        expect(ready.scene.movable[0]).toBe(false);
        for (const b of ready.scene.jointBodies) expect(ready.scene.movable[b], `body ${b}`).toBe(true);
        expect(ready.scene.movable.some((m) => !m)).toBe(true);
      }, 30_000);

      it("holds the pose of servos at their middle, then follows servo ID 1, with nothing blowing up", async () => {
        const h = await started(robot);
        const joints = ROBOTS[robot].joints;
        const d = esp32BusArm();
        const middle = jointTargets(d, null, ROBOTS[robot]);
        h.physics.handle({ type: "targets", ctrl: middle });
        h.physics.handle({ type: "run", on: true });
        h.advance(4000);
        let q = h.q();
        expect(q).toHaveLength(joints.length);
        for (let i = 0; i < joints.length; i++) expect(q[i], joints[i].name).toBeCloseTo(middle[i], 1);

        const one = d.parts.find((p) => p.type === "sts3215" && p.settings.id === 1)!;
        const moved = jointTargets(d, new Map<string, SimVisual>([[one.id, { kind: "busServo", angle: (2400 * 360) / 4096, id: 1 }]]), ROBOTS[robot]);
        expect(moved[0]).toBeCloseTo(stepsToJoint(2400, joints[0], ROBOTS[robot].middle), 6);
        h.physics.handle({ type: "targets", ctrl: moved });
        h.advance(4000);
        q = h.q();
        for (const x of q) expect(Number.isFinite(x)).toBe(true);
        expect(q[0], joints[0].name).toBeCloseTo(moved[0], 1);
      }, 60_000);

      it("ships its licence, and its meshes stay under 4 MB (8 MB for the dense ones)", () => {
        const root = join(__dirname, MODELS[robot]!.dir);
        expect(readFileSync(join(root, "LICENSE"), "utf8").length).toBeGreaterThan(500);
        const size = walk(join(root, "assets")).reduce((n, f) => n + statSync(join(root, "assets", f)).size, 0);
        expect(size).toBeLessThan(BIG[robot] ?? 4_000_000);
      });
    });
  }
});

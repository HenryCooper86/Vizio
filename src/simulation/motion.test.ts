import { describe, expect, it } from "vitest";
import * as T from "three";
import {
  MAX_KEYFRAMES,
  addKeyframe,
  bracketKeyframes,
  captureFrameData,
  evaluateMotionFrame,
  lerpJoint,
  lerpPose,
  motionContext,
  removeKeyframe,
  setKeyframeTime,
  sortedKeyframes,
  unloadedGeometry,
  updateKeyframe,
  validateDuration,
  validateName,
} from "./motion";
import { MotionPlayer } from "./player";
import type {
  MotionKeyframe,
  MotionScenario,
  SimulationFrame,
} from "../model/prototyping";
import type { ComponentItem, Pose3D, Project } from "../model/types";
import type { RobotArticulation, RobotControl } from "../robotics/types";
import { createProject, makeComponent, makeVehicle } from "../model/projects";

const pose = (overrides: Partial<Pose3D> = {}): Pose3D => ({
  x: 0,
  y: 0,
  z: 0,
  rx: 0,
  ry: 0,
  rz: 0,
  scale: 1,
  ...overrides,
});

const keyframe = (
  id: string,
  time: number,
  poses: Record<string, Pose3D>,
  joints: Record<string, { version: 1; values: Record<string, number> }> = {},
): MotionKeyframe => ({ id, time, poses, joints });

const scenario = (frames: MotionKeyframe[], duration = 4): MotionScenario => ({
  id: "s1",
  name: "Drive by",
  duration,
  keyframes: frames,
});

const control = (
  id: string,
  min: number,
  max: number,
  neutral = 0,
): RobotControl => ({
  id,
  label: id,
  ownerPartId: "p",
  unit: "deg",
  min,
  max,
  neutral,
});

describe("pose interpolation", () => {
  it("lerps position and scale linearly", () => {
    const mid = lerpPose(
      pose({ x: 0, z: -2, scale: 1 }),
      pose({ x: 4, z: 2, scale: 3 }),
      0.5,
    );
    expect(mid.x).toBeCloseTo(2);
    expect(mid.z).toBeCloseTo(0);
    expect(mid.scale).toBeCloseTo(2);
  });

  it("takes the shortest rotation arc between keyframes", () => {
    const mid = lerpPose(pose({ rz: 350 }), pose({ rz: 10 }), 0.5);
    expect(Math.abs(mid.rz)).toBeLessThan(1);
  });

  it("clamps the bracket parameter outside [0, 1]", () => {
    expect(lerpPose(pose({ x: 0 }), pose({ x: 10 }), -1).x).toBe(0);
    expect(lerpPose(pose({ x: 0 }), pose({ x: 10 }), 2).x).toBe(10);
  });
});

describe("joint interpolation", () => {
  it("falls back to the rig neutral for missing values", () => {
    const c = control("j", -90, 90, 15);
    expect(
      lerpJoint(c, { version: 1, values: { j: -30 } }, undefined, 0.5),
    ).toBeCloseTo(-7.5);
    expect(lerpJoint(c, undefined, undefined, 0.5)).toBeCloseTo(15);
  });

  it("clamps results to the control limits", () => {
    const c = control("j", -90, 90);
    expect(lerpJoint(c, { version: 1, values: { j: 500 } }, undefined, 0)).toBe(
      90,
    );
    expect(
      lerpJoint(c, { version: 1, values: { j: -500 } }, undefined, 0),
    ).toBe(-90);
    expect(
      lerpJoint(
        c,
        { version: 1, values: { j: -500 } },
        { version: 1, values: { j: 500 } },
        0.25,
      ),
    ).toBe(-90);
  });

  it("ignores inherited record keys", () => {
    const c = control("toString", -90, 90, 7);
    const crafted: RobotArticulation = { version: 1, values: { toString: 30 } };
    expect(lerpJoint(c, crafted, undefined, 0)).toBeCloseTo(30);
    expect(lerpJoint(c, undefined, crafted, 0)).toBeCloseTo(7);
    expect(lerpJoint(c, undefined, crafted, 1)).toBeCloseTo(30);
  });
});

describe("keyframe bracketing", () => {
  const frames = [
    keyframe("a", 0, { item: pose({ x: 0 }) }),
    keyframe("b", 2, { item: pose({ x: 2 }) }),
    keyframe("c", 4, { item: pose({ x: 4 }) }),
  ];

  it("clamps times before the first and after the last keyframe", () => {
    expect(bracketKeyframes(frames, -1)!.alpha).toBe(0);
    expect(bracketKeyframes(frames, 9)!.alpha).toBe(1);
  });

  it("brackets interior times between neighbors", () => {
    const bracket = bracketKeyframes(frames, 3)!;
    expect(bracket.before.id).toBe("b");
    expect(bracket.after.id).toBe("c");
    expect(bracket.alpha).toBeCloseTo(0.5);
  });

  it("holds ids missing from one bracketing keyframe", () => {
    const held = scenario([
      keyframe("a", 0, { kept: pose({ x: 5 }) }),
      keyframe("b", 1, {}),
    ]);
    const frame = evaluateMotionFrame(held, 0.5, {
      freeRoots: new Set(["kept"]),
      robots: new Map(),
    });
    expect(frame.poses.kept.x).toBe(5);
  });
});

describe("deterministic evaluation", () => {
  const frames = [
    keyframe(
      "a",
      0,
      { item: pose({ x: 0, rz: 350 }) },
      { robot: { version: 1, values: { j: -30 } } },
    ),
    keyframe(
      "b",
      2,
      { item: pose({ x: 2, rz: 10 }) },
      { robot: { version: 1, values: { j: 45 } } },
    ),
  ];
  const ctx = {
    freeRoots: new Set(["item"]),
    robots: new Map([["robot", [control("j", -90, 90)]]]),
  };

  it("reproduces identical frames for repeated playback of every step", () => {
    const play = () => {
      const player = new MotionPlayer(scenario(frames));
      const out: string[] = [];
      for (let i = 0; i < 120; i++) {
        player.stepForward();
        out.push(
          JSON.stringify(
            evaluateMotionFrame(player.scenario, player.time, ctx),
          ),
        );
      }
      return out;
    };
    expect(play()).toEqual(play());
  });

  it("yields the same frame regardless of how the time was reached", () => {
    const direct = evaluateMotionFrame(scenario(frames), 1, ctx);
    const player = new MotionPlayer(scenario(frames));
    player.seek(1);
    const viaSeek = evaluateMotionFrame(player.scenario, player.time, ctx);
    expect(direct).toEqual(viaSeek);
  });
});

describe("scenario edits", () => {
  const base = scenario([keyframe("a", 0, { item: pose() })]);

  it("rejects duplicate keyframe times", () => {
    expect(addKeyframe(base, { poses: {}, joints: {} }, 0).ok).toBe(false);
    const added = addKeyframe(base, { poses: {}, joints: {} }, 1);
    expect(added.ok).toBe(true);
    if (added.ok)
      expect(setKeyframeTime(added.scenario, "a", 1).ok).toBe(false);
  });

  it("caps scenarios at 240 keyframes and validates duration and name", () => {
    let current = scenario([keyframe("a", 0, { item: pose() })], 120);
    for (let i = 1; i < MAX_KEYFRAMES; i++) {
      const next = addKeyframe(current, { poses: {}, joints: {} }, i * 0.5);
      if (!next.ok) throw Error(next.error);
      current = next.scenario;
    }
    expect(addKeyframe(current, { poses: {}, joints: {} }, 999).ok).toBe(false);
    expect(validateDuration(0.05)).toBeNull();
    expect(validateDuration(121)).toBeNull();
    expect(validateDuration(6)).toBe(6);
    expect(validateName("  ")).toBeNull();
  });

  it("updates and removes frames while keeping time order", () => {
    const two = addKeyframe(
      base,
      { poses: { item: pose({ x: 9 }) }, joints: {} },
      1,
    );
    if (!two.ok) throw Error(two.error);
    const refreshed = updateKeyframe(two.scenario, "a", {
      poses: { item: pose({ x: 7 }) },
      joints: {},
    });
    expect(refreshed.keyframes.find((k) => k.id === "a")!.poses.item.x).toBe(7);
    const removed = removeKeyframe(refreshed, "a");
    expect(sortedKeyframes(removed).map((k) => k.id)).toEqual([
      expect.any(String),
    ]);
    const retimed = setKeyframeTime(two.scenario, "a", 0.5);
    if (!retimed.ok) throw Error(retimed.error);
    expect(retimed.scenario.keyframes.map((k) => k.time)).toEqual([0.5, 1]);
  });
});

describe("capture", () => {
  function project(): Project {
    const p = createProject("Rig");
    const vehicle = makeVehicle("car", "top");
    vehicle.pose3d = pose();
    p.vehicle = vehicle;
    const free = makeComponent("lidar", { x: 100, y: 100 });
    free.pose3d = pose({ x: 1, y: 1, z: 1 });
    const mounted = makeComponent("camera", { x: 200, y: 100 });
    mounted.mount = { hostId: vehicle.id, mountId: "roof" };
    mounted.pose3d = pose({ x: 2, y: 2, z: 2 });
    const arm = makeComponent("robotarm", { x: 300, y: 100 });
    arm.pose3d = pose({ x: 3, y: 3, z: 3 });
    p.items = [free, mounted, arm];
    return p;
  }

  it("captures poses for free roots only and joints for every robot host", () => {
    const p = project();
    const data = captureFrameData(p);
    const ids = Object.keys(data.poses);
    expect(ids).toContain(p.vehicle!.id);
    expect(ids).toContain(p.items[0].id);
    expect(ids).not.toContain(p.items[1].id);
    const arm = p.items[2];
    const joints = data.joints[arm.id];
    expect(joints.version).toBe(1);
    expect(Object.keys(joints.values).length).toBeGreaterThan(0);
  });

  it("classifies free roots and robot hosts consistently with capture", () => {
    const p = project();
    const ctx = motionContext(p);
    expect(ctx.freeRoots.has(p.items[1].id)).toBe(false);
    expect(ctx.robots.has(p.items[2].id)).toBe(true);
    expect(Object.hasOwn(captureFrameData(p).poses, "toString")).toBe(false);
  });

  it("captures robot joint values from the current articulation", () => {
    const p = project();
    const arm = p.items[2] as ComponentItem;
    const ctx = motionContext(p);
    const first = ctx.robots.get(arm.id)![0];
    arm.articulation = { version: 1, values: { [first.id]: first.min + 1 } };
    expect(captureFrameData(p).joints[arm.id].values[first.id]).toBeCloseTo(
      first.min + 1,
    );
  });

  it("retains arbitrary item IDs through capture, JSON and interpolation", () => {
    const p = project();
    p.items[0].id = "toString";
    p.items[2].id = "__proto__";
    const ctx = motionContext(p);
    const first = JSON.parse(
      JSON.stringify(captureFrameData(p)),
    ) as SimulationFrame;
    p.items[0].pose3d!.x = 9;
    const last = captureFrameData(p);
    const frame = evaluateMotionFrame(
      scenario([
        keyframe("a", 0, first.poses, first.joints),
        keyframe("b", 2, last.poses, last.joints),
      ]),
      1,
      ctx,
    );
    expect(frame.poses[p.items[0].id].x).toBe(5);
    expect(Object.hasOwn(frame.poses, p.items[2].id)).toBe(true);
    expect(frame.poses[p.items[2].id].x).toBe(3);
    expect(Object.hasOwn(frame.joints, p.items[2].id)).toBe(true);
    expect(frame.joints[p.items[2].id]).toEqual(first.joints[p.items[2].id]);
  });
});

describe("unloadedGeometry", () => {
  it("flags pending/missing custom roots by label and ignores finished ones", () => {
    const p = createProject("G");
    const vehicle = makeVehicle("car", "top");
    p.vehicle = vehicle;
    const lidar = makeComponent("lidar", { x: 100, y: 100 });
    p.items = [lidar];
    const uploaded = new T.Object3D();
    uploaded.userData.simulationGeometry = "uploaded";
    const illustrative = new T.Object3D();
    illustrative.userData.simulationGeometry = "illustrative";
    const missing = new T.Object3D();
    missing.userData.simulationGeometry = "missing";
    const pending = new T.Object3D();
    pending.userData.simulationGeometry = "pending";
    const roots = new Map<string, T.Object3D>([
      ["unrelated", illustrative],
      [lidar.id, missing],
      [vehicle.id, pending],
    ]);
    roots.set("done", uploaded);
    expect(unloadedGeometry(p, roots)).toEqual([
      `${lidar.label} (missing)`,
      `${vehicle.label} (pending)`,
    ]);
  });
});

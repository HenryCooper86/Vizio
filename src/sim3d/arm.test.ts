import { describe, expect, it } from "vitest";
import { builder } from "../checks/testing";
import { rdkX5Vision } from "../examples/rdkX5Vision";
import { obstacleCar } from "../examples/obstacleCar";
import type { SimVisual } from "../sim/types";
import { runChecks } from "../checks";
import { duplicatePart, setPartJoint } from "../design/commands";
import type { JointId } from "../design/joint";
import { parseDesign } from "../design/schema";
import { esp32RobotArm } from "../examples/esp32RobotArm";
import { boardsIn, buildBoard, createShell } from "../sim/console";
import { ARM_JOINTS, COMAU_JOINTS, MID_STEPS, ROBOTS, armIn, degreesToJoint, hobbyToJoint, jointMiddle, jointTargets, stepsToJoint, toDegrees } from "./arm";
import { HOBBY_DEGREES, moveHelp } from "./commands";

import xml from "./model/so_arm100.xml?raw";

/** A design with STS3215s at these bus IDs (and nothing else). */
function servos(...ids: number[]) {
  const b = builder();
  const parts = ids.map((id) => b.add("sts3215", { id }));
  return { design: b.design, parts };
}

describe("the arm's joints match the shipped MJCF", () => {
  it("each joint's class range is the one arm.ts uses, and the actuators are in bus-ID order", () => {
    for (const j of ARM_JOINTS) {
      const cls = new RegExp(`<default class="${j.name}">\\s*<joint axis="[^"]+" range="([^"]+)"`).exec(xml);
      expect(cls, j.name).not.toBeNull();
      expect(cls![1].split(" ").map(Number), j.name).toEqual([...j.range]);
    }
    const actuators = [...xml.matchAll(/<position class="(\w+)" name="(\w+)" joint="(\w+)" inheritrange="1"\/>/g)].map((m) => m[2]);
    expect(actuators).toEqual(ARM_JOINTS.map((j) => j.name));
  });
});

describe("servo position to joint angle", () => {
  it("the servo's middle (2048) is the middle of each joint's range; the symmetric joints' middle is the MJCF zero", () => {
    for (const j of ARM_JOINTS) expect(stepsToJoint(MID_STEPS, j)).toBeCloseTo(jointMiddle(j), 12);
    const byName = Object.fromEntries(ARM_JOINTS.map((j) => [j.name, j]));
    for (const n of ["Rotation", "Wrist_Pitch", "Wrist_Roll"]) expect(jointMiddle(byName[n])).toBe(0);
    expect(jointMiddle(byName.Pitch)).toBeCloseTo(-1.573, 6);
    expect(jointMiddle(byName.Elbow)).toBeCloseTo(1.483, 6);
    expect(jointMiddle(byName.Jaw)).toBeCloseTo(0.788, 6);
  });

  it("4096 steps a turn, more steps the positive way, clamped to the range", () => {
    const pan = ARM_JOINTS[0];
    expect(stepsToJoint(MID_STEPS + 1024, pan)).toBeCloseTo(Math.PI / 2, 12);
    expect(stepsToJoint(MID_STEPS - 512, pan)).toBeCloseTo(-Math.PI / 4, 12);
    expect(stepsToJoint(4095, pan)).toBe(1.92);
    expect(stepsToJoint(0, pan)).toBe(-1.92);
    const jaw = ARM_JOINTS[5];
    expect(stepsToJoint(4095, jaw)).toBe(1.75);
    expect(stepsToJoint(0, jaw)).toBe(-0.174);
  });

  it("the console's horn degrees are steps × 360 / 4096", () => {
    const pan = ARM_JOINTS[0];
    expect(degreesToJoint(180, pan)).toBeCloseTo(0, 12);
    expect(degreesToJoint((3000 * 360) / 4096, pan)).toBeCloseTo(stepsToJoint(3000, pan), 12);
    expect(toDegrees(stepsToJoint(3000, pan))).toBe(84); // (3000 − 2048) × 360 / 4096 = 83.7°
  });
});

describe("armIn", () => {
  it("no STS3215 with an ID any robot has a joint for (1 to 25, the Asimov 1's, R168) is nothing to show", () => {
    expect(armIn(obstacleCar())).toEqual({ kind: "none", servos: 0 });
    expect(armIn(servos(26, 30).design)).toEqual({ kind: "none", servos: 2 });
    expect(armIn(servos(21, 25).design).kind).toBe("arm");
  });

  it("IDs past 6 are joints of the Asimov 1 and the Go2 only: the picker stays in reach, the SO-ARM100 has none of them (R162, R171)", () => {
    const { design, parts } = servos(7, 12);
    expect(armIn(design)).toEqual({ kind: "arm", parts: {}, missing: [1, 2, 3, 4, 5, 6], shared: [], hobby: false });
    const humanoid = armIn(design, ROBOTS["asimov-1"]);
    expect(humanoid.kind === "arm" && humanoid.parts).toEqual({ 7: parts[0], 12: parts[1] });
    expect(humanoid.kind === "arm" && humanoid.missing).toHaveLength(23);
  });

  it("a whole arm: six servos, one per ID", () => {
    const { design, parts } = servos(1, 2, 3, 4, 5, 6);
    const arm = armIn(design);
    expect(arm).toEqual({ kind: "arm", parts: { 1: parts[0], 2: parts[1], 3: parts[2], 4: parts[3], 5: parts[4], 6: parts[5] }, missing: [], shared: [], hobby: false });
  });

  it("a partial arm names the missing IDs; a shared ID is named and the first servo kept", () => {
    const { design, parts } = servos(2, 1, 2, 9);
    const arm = armIn(design);
    expect(arm).toEqual({ kind: "arm", parts: { 1: parts[1], 2: parts[0] }, missing: [3, 4, 5, 6], shared: [2], hobby: false });
  });

  it("the Vision robot head's one servo (ID 1, the default) is the shoulder pan of a partial arm", () => {
    const arm = armIn(rdkX5Vision());
    expect(arm.kind === "arm" && arm.missing).toEqual([2, 3, 4, 5, 6]);
  });
});

describe("jointTargets", () => {
  it("without visuals every joint holds the servo's middle", () => {
    const { design } = servos(1, 2, 3, 4, 5, 6);
    expect(jointTargets(design, null)).toEqual(ARM_JOINTS.map((j) => stepsToJoint(MID_STEPS, j)));
  });

  it("each joint follows the horn of the servo whose live ID is its own; missing or unsimulated joints hold the middle", () => {
    const { design, parts } = servos(1, 2, 3);
    const visuals = new Map<string, SimVisual>([
      [parts[0], { kind: "busServo", angle: 270, id: 1 }],
      // The third part's servo was told a new ID by code: it now drives joint 5.
      [parts[2], { kind: "busServo", angle: 90, id: 5 }],
      ["not-a-servo", { kind: "busServo", angle: 0, id: 4 }],
    ]);
    const t = jointTargets(design, visuals);
    expect(t[0]).toBeCloseTo(Math.PI / 2, 9);
    expect(t[1]).toBeCloseTo(jointMiddle(ARM_JOINTS[1]), 9);
    expect(t[2]).toBeCloseTo(jointMiddle(ARM_JOINTS[2]), 9);
    expect(t[3]).toBeCloseTo(0, 9);
    expect(t[4]).toBeCloseTo(-Math.PI / 2, 9);
  });

  it("two servos answering to one ID: the first in the design wins", () => {
    const { design, parts } = servos(1, 1);
    const visuals = new Map<string, SimVisual>([
      [parts[1], { kind: "busServo", angle: 90, id: 1 }],
      [parts[0], { kind: "busServo", angle: 200, id: 1 }],
    ]);
    expect(jointTargets(design, visuals)[0]).toBeCloseTo((20 * Math.PI) / 180, 9);
  });
});

// Ruling R161: a hobby servo has no bus ID, so the maker says on the part which joint it is.
describe("hobby servos as joints", () => {
  const robotArm = () => esp32RobotArm();
  const servoIds = (d: ReturnType<typeof robotArm>) => d.parts.filter((p) => p.type === "sg90").map((p) => p.id);

  it("only a hobby servo takes a joint, a copy doesn't keep it, and a loaded design keeps only a valid one", () => {
    const b = builder();
    const sg = b.add("sg90");
    const esp = b.add("esp32-devkitc");
    let d = setPartJoint(b.design, sg, 3);
    expect(d.parts.find((p) => p.id === sg)!.joint).toBe(3);
    expect(setPartJoint(d, esp, 2)).toBe(d);
    expect(setPartJoint(d, sg, 7 as JointId)).toBe(d);
    expect(setPartJoint(d, sg, 3)).toBe(d);
    const copy = duplicatePart(d, sg);
    expect(copy.design.parts.find((p) => p.id === copy.partId)!.joint).toBeUndefined();
    const raw = JSON.parse(JSON.stringify(d));
    expect(parseDesign(raw).parts.find((p) => p.id === sg)!.joint).toBe(3);
    raw.parts.find((p: { id: string }) => p.id === sg).joint = 9;
    raw.parts.find((p: { id: string }) => p.id === esp).joint = 2;
    expect(parseDesign(raw).parts.every((p) => p.joint === undefined)).toBe(true);
    d = setPartJoint(d, sg, null);
    expect("joint" in d.parts.find((p) => p.id === sg)!).toBe(false);
  });

  it("the Robot arm example is an arm: base, shoulder, elbow and gripper are joints 1, 2, 3 and 6", () => {
    const d = robotArm();
    const [base, shoulder, elbow, gripper] = servoIds(d);
    expect(armIn(d)).toEqual({ kind: "arm", parts: { 1: base, 2: shoulder, 3: elbow, 6: gripper }, missing: [4, 5], shared: [], hobby: true });
  });

  it("a horn at 90° is the joint's middle, a degree of horn a degree of joint, clamped to the range", () => {
    const pan = ARM_JOINTS[0];
    expect(hobbyToJoint(90, pan)).toBeCloseTo(jointMiddle(pan), 6);
    expect(hobbyToJoint(150, pan) - hobbyToJoint(90, pan)).toBeCloseTo(Math.PI / 3, 6);
    expect(hobbyToJoint(0, ARM_JOINTS[5])).toBeCloseTo(Math.max(ARM_JOINTS[5].range[0], jointMiddle(ARM_JOINTS[5]) - Math.PI / 2), 6);
    expect(hobbyToJoint(90, COMAU_JOINTS[1], "zero")).toBeCloseTo(0, 6);
  });

  it("the joints follow the servos' horns; an STS3215 on the same joint placed first wins and the arm is no longer all hobby", () => {
    const d = robotArm();
    const [base, , elbow] = servoIds(d);
    const visuals = new Map<string, SimVisual>([
      [base, { kind: "servo", angle: 150 }],
      [elbow, { kind: "servo", angle: 30 }],
    ]);
    const t = jointTargets(d, visuals);
    expect(t[0]).toBeCloseTo(hobbyToJoint(150, ARM_JOINTS[0]), 6);
    expect(t[2]).toBeCloseTo(hobbyToJoint(30, ARM_JOINTS[2]), 6);
    expect(t[1]).toBeCloseTo(jointMiddle(ARM_JOINTS[1]), 6);
    expect(t[3]).toBeCloseTo(jointMiddle(ARM_JOINTS[3]), 6);

    const b = builder();
    const bus = b.add("sts3215", { id: 1 });
    const sg = b.add("sg90");
    const mixed = setPartJoint(b.design, sg, 1);
    const arm = armIn(mixed);
    expect(arm.kind === "arm" && [arm.parts[1], arm.shared, arm.hobby]).toEqual([bus, [1], false]);
    const both = new Map<string, SimVisual>([
      [bus, { kind: "busServo", angle: 180, id: 1 }],
      [sg, { kind: "servo", angle: 0 }],
    ]);
    expect(jointTargets(mixed, both)[0]).toBeCloseTo(jointMiddle(ARM_JOINTS[0]), 6);
  });

  it("the 3D tab's line for it is the Serial Monitor's own, and it turns joint 1", () => {
    const d = robotArm();
    const help = moveHelp(d);
    expect(help).toEqual([{ kind: "code", lines: [`servo1 ${HOBBY_DEGREES}`] }]);
    const board = buildBoard(d, runChecks(d), boardsIn(d)[0].id)!;
    const sh = createShell(board, d, "en")!;
    const out = sh.run((help[0] as { lines: string[] }).lines[0]);
    for (let i = 0; i < 10; i++) board.tick(100);
    expect(out.join("\n")).toMatch(/150 deg/);
    expect(jointTargets(d, board.visuals())[0]).toBeCloseTo(hobbyToJoint(150, ARM_JOINTS[0]), 2);
  });
});

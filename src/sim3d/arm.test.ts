import { describe, expect, it } from "vitest";
import { builder } from "../checks/testing";
import { rdkX5Vision } from "../examples/rdkX5Vision";
import { obstacleCar } from "../examples/obstacleCar";
import type { SimVisual } from "../sim/types";
import { ARM_JOINTS, MID_STEPS, armIn, degreesToJoint, jointMiddle, jointTargets, stepsToJoint, toDegrees } from "./arm";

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
  it("no STS3215 with an ID from 1 to 6 is no arm", () => {
    expect(armIn(obstacleCar())).toEqual({ kind: "none", servos: 0 });
    expect(armIn(servos(7, 12).design)).toEqual({ kind: "none", servos: 2 });
  });

  it("a whole arm: six servos, one per ID", () => {
    const { design, parts } = servos(1, 2, 3, 4, 5, 6);
    const arm = armIn(design);
    expect(arm).toEqual({ kind: "arm", parts: { 1: parts[0], 2: parts[1], 3: parts[2], 4: parts[3], 5: parts[4], 6: parts[5] }, missing: [], shared: [] });
  });

  it("a partial arm names the missing IDs; a shared ID is named and the first servo kept", () => {
    const { design, parts } = servos(2, 1, 2, 9);
    const arm = armIn(design);
    expect(arm).toEqual({ kind: "arm", parts: { 1: parts[1], 2: parts[0] }, missing: [3, 4, 5, 6], shared: [2] });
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

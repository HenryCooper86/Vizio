import { describe, expect, it } from "vitest";
import { ARM_JOINTS } from "./arm";
import { jointOfPart, jointParts, movedJoints, SERVO_RATE, slew } from "./link";

describe("which part drives which joint", () => {
  const parts = { 1: "p1", 2: "p2", 4: "p4" };
  it("lists a part for each joint, null where none drives it", () => {
    expect(jointParts(ARM_JOINTS, parts)).toEqual(["p1", "p2", null, "p4", null, null]);
  });
  it("finds the joint of a part, or -1", () => {
    expect(jointOfPart(ARM_JOINTS, parts, "p4")).toBe(3);
    expect(jointOfPart(ARM_JOINTS, parts, "other")).toBe(-1);
    expect(jointOfPart(ARM_JOINTS, parts, null)).toBe(-1);
  });
});

describe("movedJoints", () => {
  it("names the joints whose target changed", () => {
    expect(movedJoints([0, 0, 0], [0, 0.5, 0, ])).toEqual([1]);
  });
  it("ignores noise, a first reading and non-numbers", () => {
    expect(movedJoints([0, 0], [0.001, 0])).toEqual([]);
    expect(movedJoints(null, [1, 2])).toEqual([]);
    expect(movedJoints([0, 0], [Number.NaN, 1])).toEqual([1]);
  });
});

describe("a servo's speed", () => {
  it("is the STS3215's 60° in 0.222 s", () => {
    expect((SERVO_RATE * 180) / Math.PI).toBeCloseTo(270.27, 1);
  });
  it("moves a step toward the target and stops on it", () => {
    expect(slew(0, 1, 2, 0.1)).toBeCloseTo(0.2);
    expect(slew(1, 0, 2, 0.1)).toBeCloseTo(0.8);
    expect(slew(0.95, 1, 2, 0.1)).toBe(1);
    expect(slew(1, 1, 2, 0.1)).toBe(1);
  });
});

import { expect, it } from "vitest";
import { evaluateRobot, validateRobotAssembly } from "./kinematics";
import {
  identityFrame,
  composeFrame,
  inverseFrame,
  axisAngle,
  transformPoint,
} from "./math";
import type { RobotAssembly } from "./types";
const rig: RobotAssembly = {
  asset: "test",
  version: 1,
  view: {
    right: [1, 0, 0],
    up: [0, 1, 0],
    depth: [0, 0, 1],
    origin: [50, 50],
    unitsPerMeter: [50, 50],
  },
  controls: [
    {
      id: "bend",
      label: "Bend",
      ownerPartId: "forearm",
      unit: "deg",
      min: -180,
      max: 180,
      neutral: 0,
    },
  ],
  parts: [
    {
      id: "shoulder",
      label: "Shoulder",
      parentId: null,
      rest: identityFrame(),
      drives: [],
      solids: [],
    },
    {
      id: "forearm",
      label: "Forearm",
      parentId: "shoulder",
      rest: { ...identityFrame(), position: [1, 0, 0] },
      drives: [{ controlId: "bend", axis: [0, 0, 1], gain: 1 }],
      solids: [],
    },
    {
      id: "hand",
      label: "Hand",
      parentId: "forearm",
      rest: { ...identityFrame(), position: [1, 0, 0] },
      drives: [],
      solids: [],
    },
  ],
};
it("rotates the downstream link around the joint without moving the parent", () => {
  const out = evaluateRobot(rig, { version: 1, values: { bend: 90 } });
  expect(out.frames.get("hand")!.position[0]).toBeCloseTo(1);
  expect(out.frames.get("hand")!.position[1]).toBeCloseTo(1);
  expect(out.frames.get("shoulder")).toEqual(identityFrame());
  expect(evaluateRobot(rig).frames.get("hand")!.position).toEqual([2, 0, 0]);
  expect(
    evaluateRobot(
      { ...rig, parts: [...rig.parts].reverse() },
      { version: 1, values: { bend: 90 } },
    ),
  ).toEqual(out);
});
it("evaluates instances independently and retains their source rest transforms", () => {
  const saved = JSON.stringify(rig),
    first = evaluateRobot(rig, { version: 1, values: { bend: 90 } });
  evaluateRobot(rig, { version: 1, values: { bend: -90 } });
  expect(first.frames.get("hand")!.position[1]).toBeCloseTo(1);
  expect(JSON.stringify(rig)).toBe(saved);
});
it("rejects malformed cyclic and missing-parent assemblies", () => {
  expect(() =>
    validateRobotAssembly({
      ...rig,
      parts: rig.parts.map((p) =>
        p.id === "shoulder" ? { ...p, parentId: "hand" } : p,
      ),
    }),
  ).toThrow();
  expect(() =>
    validateRobotAssembly({
      ...rig,
      parts: rig.parts.filter((p) => p.id !== "shoulder"),
    }),
  ).toThrow();
});
it("composes and inverts a rotated translated frame", () => {
  const frame = {
    position: [1, 2, 3] as const,
    rotation: axisAngle([0, 0, 1], 90),
  };
  const p = transformPoint(frame, [1, 0, 0]);
  expect(p[0]).toBeCloseTo(1);
  expect(p[1]).toBeCloseTo(3);
  const origin = composeFrame(inverseFrame(frame), frame);
  origin.position.forEach((v) => expect(v).toBeCloseTo(0));
});
it("rejects nonfinite drive axes before they reach rendering", () => {
  const invalid = {
    ...rig,
    parts: rig.parts.map((p) =>
      p.id === "forearm"
        ? {
            ...p,
            drives: [
              { controlId: "bend", axis: [NaN, 0, 0] as const, gain: 1 },
            ],
          }
        : p,
    ),
  };
  expect(() => validateRobotAssembly(invalid)).toThrow();
});

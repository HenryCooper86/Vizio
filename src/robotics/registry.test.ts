import { transformPoint } from "./math";
import { expect, it } from "vitest";
import { ROBOTICS_CATALOG } from "../assets/roboticsCatalog";
import { robotAssembly } from "./registry";
import { evaluateRobot, validateRobotAssembly } from "./kinematics";
import { solidFaces } from "./primitives";
it("provides valid selectable geometry and bounded controls for every robotics asset", () => {
  for (const asset of ROBOTICS_CATALOG) {
    const rig = robotAssembly(asset.id)!;
    expect(rig, asset.id).toBeDefined();
    validateRobotAssembly(rig);
    const evaluated = evaluateRobot(rig);
    expect(evaluated.frames.size).toBe(rig.parts.length);
    expect(rig.parts.length).toBeGreaterThan(1);
    for (const part of rig.parts) {
      expect(part.solids.length, part.id).toBeGreaterThan(0);
      for (const solid of part.solids) {
        const faces = solidFaces(solid);
        expect(faces.length).toBeGreaterThan(3);
        expect(faces.flat(2).every(Number.isFinite)).toBe(true);
      }
    }
  }
  expect(robotAssembly("helmet")).toBeUndefined();
});
it("opens the two gripper jaws symmetrically and curls downstream finger segments", () => {
  const gripper = robotAssembly("robotgripper")!,
    closed = evaluateRobot(gripper, {
      version: 1,
      values: { "gripper.opening": 0 },
    }),
    open = evaluateRobot(gripper, {
      version: 1,
      values: { "gripper.opening": 80 },
    });
  expect(
    open.frames.get("left-jaw")!.position[0] -
      closed.frames.get("left-jaw")!.position[0],
  ).toBeCloseTo(-0.04);
  expect(
    open.frames.get("right-jaw")!.position[0] -
      closed.frames.get("right-jaw")!.position[0],
  ).toBeCloseTo(0.04);
  const hand = robotAssembly("robotichand")!;
  const neutral = evaluateRobot(hand),
    curled = evaluateRobot(hand, { version: 1, values: { "index.curl": 60 } });
  expect(curled.frames.get("index-tip")!.position).not.toEqual(
    neutral.frames.get("index-tip")!.position,
  );
  expect(curled.frames.get("palm")).toEqual(neutral.frames.get("palm"));
});
it("keeps every neutral assembly inside its declared physical envelope", () => {
  for (const asset of ROBOTICS_CATALOG) {
    const rig = robotAssembly(asset.id)!,
      state = evaluateRobot(rig),
      points = rig.parts.flatMap((p) =>
        p.solids.flatMap((s) =>
          solidFaces(s)
            .flat()
            .map((v) => transformPoint(state.frames.get(p.id)!, v)),
        ),
      );
    for (let axis = 0; axis < 3; axis++) {
      const min = Math.min(...points.map((v) => v[axis])),
        max = Math.max(...points.map((v) => v[axis]));
      expect(min, asset.id).toBeGreaterThanOrEqual(
        -asset.modelSize[axis] / 2 - 1e-6,
      );
      expect(max, asset.id).toBeLessThanOrEqual(
        asset.modelSize[axis] / 2 + 1e-6,
      );
    }
  }
});

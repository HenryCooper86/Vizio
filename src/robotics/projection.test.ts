import { expect, it } from "vitest";
import { assembly } from "./assemblies/builder";
import { block } from "./primitives";
import { robotAssembly } from "./registry";
import {
  projectRobot,
  projectRobotPoint,
  robotLocalBounds,
} from "./projection";
import { itemBounds } from "../editor/geometry";
import { makeComponent } from "../model/projects";
it("projects a known rotating link without rescaling its neutral frame", () => {
  const b = assembly("analytic", 2, 2);
  b.part(
    "arm",
    "Arm",
    null,
    [0, 0, 0],
    [block("link", [1, 0.2, 0.2], [0.5, 0, 0])],
  );
  b.control("arm", "turn", "Turn", [0, 0, 1], -180, 180);
  const rig = b.finish(),
    neutral = projectRobot(rig),
    posed = projectRobot(rig, { version: 1, values: { turn: 90 } });
  expect(neutral.bounds.width).toBeCloseTo(43);
  expect(posed.bounds.height).toBeCloseTo(45);
  expect(posed.bounds.y).toBeCloseTo(5);
  expect(projectRobotPoint(rig, [0, 0, 1])).toEqual([50, 50]);
  expect(
    posed.faces.flatMap((f) => f.points.flat()).every(Number.isFinite),
  ).toBe(true);
});
it("extends humanoid bounds and keeps independent poses and rotated item bounds", () => {
  const rig = robotAssembly("humanoid")!,
    a = projectRobot(rig),
    state = { version: 1 as const, values: { "left-shoulder.roll": -90 } },
    b = projectRobot(rig, state);
  expect(b.bounds.width).toBeGreaterThan(a.bounds.width);
  expect(projectRobot(rig)).toBe(a);
  expect(projectRobot(rig, state)).toBe(b);
  const item = makeComponent("humanoid", { x: 20, y: 30 });
  if (item.kind !== "component") throw Error();
  const posed = { ...item, articulation: state, rotation: 90 };
  const local = robotLocalBounds(posed)!;
  expect(itemBounds(posed).height).toBeCloseTo(local.width);
  expect(itemBounds(posed).width).toBeCloseTo(local.height);
});

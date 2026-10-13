import { expect, it } from "vitest";
import { jointDragValue } from "./robotJointControls";
import { componentModel } from "./models";
import { applyRobotPose } from "./roboticsParts";
import { robotAssembly } from "../robotics/registry";
import * as T from "three";
it("computes signed joint angles", () => {
  expect(jointDragValue(10, [1, 0, 0], [0, 1, 0], [0, 0, 1])).toBeCloseTo(100);
  expect(jointDragValue(10, [1, 0, 0], [0, -1, 0], [0, 0, 1])).toBeCloseTo(-80);
});
it("moves named part groups without rebuilding meshes or moving another instance", () => {
  const a = componentModel("humanoid", "#246bce", "realistic"),
    b = componentModel("humanoid", "#246bce", "realistic");
  let hand: T.Object3D | undefined;
  a.traverse((o) => {
    if (o.userData.robotPartId === "left-hand" && o.type === "Group") hand = o;
  });
  expect(hand).toBeDefined();
  const before = hand!.position.clone(),
    geometries: T.BufferGeometry[] = [];
  a.traverse((o) => {
    if (o instanceof T.Mesh) geometries.push(o.geometry);
  });
  applyRobotPose(a, robotAssembly("humanoid")!, {
    version: 1,
    values: { "left-shoulder.roll": -90 },
  });
  expect(hand!.position.equals(before)).toBe(false);
  let other: T.Object3D | undefined;
  b.traverse((o) => {
    if (o.userData.robotPartId === "left-hand" && o.type === "Group") other = o;
  });
  expect(other!.position.equals(before)).toBe(true);
  const after: T.BufferGeometry[] = [];
  a.traverse((o) => {
    if (o instanceof T.Mesh) after.push(o.geometry);
  });
  expect(after).toEqual(geometries);
});

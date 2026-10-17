import { afterEach, expect, it } from "vitest";
import {
  createRobotJointControls,
  jointDragValue,
  type JointHandle,
} from "./robotJointControls";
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

const jointCleanups: (() => void)[] = [];
afterEach(() => {
  jointCleanups.splice(0).forEach((dispose) => dispose());
});
function jointHarness(overrides: Partial<JointHandle> = {}) {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(45, 1, 0.1, 100),
    canvas = document.createElement("canvas"),
    previews: number[] = [];
  camera.position.z = 5;
  camera.updateMatrixWorld(true);
  canvas.getBoundingClientRect = () =>
    ({ left: 0, top: 0, width: 400, height: 400 }) as DOMRect;
  canvas.setPointerCapture = () => {};
  canvas.hasPointerCapture = () => false;
  const handle: JointHandle = {
    itemId: "robot",
    controlId: "joint",
    unit: "deg",
    value: 0,
    min: -180,
    max: 180,
    origin: new T.Vector3(),
    axis: new T.Vector3(0, 0, 1),
    radius: 1,
    scale: 1,
    gain: 1,
    ...overrides,
  };
  const controls = createRobotJointControls(
    scene,
    camera,
    canvas,
    {
      begin: () => true,
      preview: (value) => {
        previews.push(value);
        // The stage receives each preview, but commit keeps that project identity.
        controls.update({ ...handle, value });
      },
      commit: () => {},
      cancel: () => {},
    },
    () => {},
  );
  controls.update(handle);
  jointCleanups.push(() => controls.dispose());
  const pointer = (type: string, x: number, y: number) => {
    const point = new T.Vector3(x, y, 0).project(camera);
    const event = new MouseEvent(type, {
      clientX: (point.x + 1) * 200,
      clientY: (1 - point.y) * 200,
      button: 0,
      bubbles: true,
    });
    Object.defineProperty(event, "pointerId", { value: 1 });
    canvas.dispatchEvent(event);
  };
  return {
    previews,
    pointer,
    angle(type: string, degrees: number) {
      const radians = T.MathUtils.degToRad(degrees);
      pointer(type, Math.cos(radians), Math.sin(radians));
    },
  };
}
it("starts consecutive angular drags from the last committed preview", () => {
  const h = jointHarness();
  h.angle("pointerdown", 0);
  h.angle("pointermove", 60);
  h.angle("pointerup", 60);
  h.angle("pointerdown", 60);
  h.angle("pointermove", 120);
  h.angle("pointerup", 120);
  expect(h.previews).toHaveLength(2);
  expect(h.previews[0]).toBeCloseTo(60);
  expect(h.previews[1]).toBeCloseTo(120);
});
it("starts consecutive linear drags from the last committed preview", () => {
  const h = jointHarness({
    unit: "mm",
    value: 20,
    min: 0,
    max: 80,
    axis: new T.Vector3(1, 0, 0),
  });
  for (let n = 0; n < 2; n++) {
    h.pointer("pointerdown", 1, 0);
    h.pointer("pointermove", 1.02, 0);
    h.pointer("pointerup", 1.02, 0);
  }
  expect(h.previews).toHaveLength(2);
  expect(h.previews[0]).toBeCloseTo(40);
  expect(h.previews[1]).toBeCloseTo(60);
});
it("responds immediately when reversing an angular drag at either limit", () => {
  const h = jointHarness({ value: 80, min: 0, max: 90 });
  h.angle("pointerdown", 0);
  h.angle("pointermove", 90);
  h.angle("pointermove", 80);
  h.angle("pointermove", -80);
  h.angle("pointermove", -70);
  expect(h.previews).toHaveLength(4);
  [90, 80, 0, 10].forEach((value, i) =>
    expect(h.previews[i]).toBeCloseTo(value),
  );
});
it("responds immediately when reversing a linear drag at either limit with negative gain", () => {
  const h = jointHarness({
    unit: "mm",
    value: 70,
    min: 0,
    max: 80,
    gain: -0.5,
    axis: new T.Vector3(1, 0, 0),
  });
  h.pointer("pointerdown", 1, 0);
  h.pointer("pointermove", 0.98, 0);
  h.pointer("pointermove", 0.985, 0);
  h.pointer("pointermove", 1.085, 0);
  h.pointer("pointermove", 1.08, 0);
  expect(h.previews).toHaveLength(4);
  [80, 70, 0, 10].forEach((value, i) =>
    expect(h.previews[i]).toBeCloseTo(value),
  );
});

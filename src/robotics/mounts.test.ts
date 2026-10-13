import { expect, it } from "vitest";
import { makeComponent, createProject } from "../model/projects";
import { applyCommand } from "../editor/commands";
import { parseProject } from "../model/schema";
import {
  mountDefinition,
  mountPlacement2d,
  bindingAdjust2d,
  mountPose3d,
  bindingAdjust3d,
} from "../assets/interactions";
import { robotMountFrame } from "./mounts";
it.each([false, true])(
  "moves nested attached hardware in one joint command (reversed=%s)",
  (reverse) => {
    const p = createProject(),
      arm = makeComponent("robotarm", { x: 100, y: 100 }),
      sensor = makeComponent("forcetorquesensor", { x: 0, y: 0 }),
      gripper = makeComponent("robotgripper", { x: 0, y: 0 });
    p.vehicle = null;
    arm.pose3d = { x: 1, y: 2, z: 3, rx: 0, ry: 90, rz: 0, scale: 2 };
    p.items = reverse ? [gripper, sensor, arm] : [arm, sensor, gripper];
    let bound = applyCommand(p, {
      type: "mount",
      id: sensor.id,
      hostId: arm.id,
      mountId: "tool",
    });
    bound = applyCommand(bound, {
      type: "mount",
      id: gripper.id,
      hostId: sensor.id,
      mountId: "tool",
    });
    const next = applyCommand(bound, {
      type: "setRobotJoint",
      id: arm.id,
      controlId: "wrist.pitch",
      value: 45,
    });
    for (const id of [sensor.id, gripper.id])
      expect(next.items.find((i) => i.id === id)!.pose3d).not.toEqual(
        bound.items.find((i) => i.id === id)!.pose3d,
      );
    const anchor = robotMountFrame("robotarm", "tool", {
        version: 1,
        values: { "wrist.pitch": 45 },
      })!,
      actual = next.items.find((i) => i.id === sensor.id)!.pose3d!;
    expect(actual.x).toBeCloseTo(1 + 2 * anchor.position[2]);
    expect(actual.y).toBeCloseTo(2 + 2 * anchor.position[1]);
    expect(actual.z).toBeCloseTo(3 - 2 * anchor.position[0]);
    expect(parseProject(JSON.parse(JSON.stringify(next)))).toEqual(next);
    const detached = applyCommand(next, { type: "detach", id: gripper.id });
    expect(detached.items.find((i) => i.id === gripper.id)!.pose3d).toEqual(
      next.items.find((i) => i.id === gripper.id)!.pose3d,
    );
  },
);
it.each([
  ["humanoid", "head", "microcamera", "neck.pitch"],
  ["jointactuator", "shaft", "rotaryencoder", "shaft.rotation"],
] as const)(
  "follows %s mount with legacy offsets and inverse edits",
  (asset, mountId, childAsset, joint) => {
    const host = makeComponent(asset, { x: 20, y: 30 }),
      child = makeComponent(childAsset, { x: 0, y: 0 });
    host.rotation = 35;
    host.pose3d = { x: 1, y: 2, z: 3, rx: 15, ry: 25, rz: 35, scale: 1.7 };
    const mount = mountDefinition(host, mountId)!,
      binding = {
        hostId: host.id,
        mountId,
        adjust2d: { dx: 12, dy: -8, rotation: 9 },
        adjust3d: { x: 0.03, y: 0.02, z: -0.01, rx: 4, ry: 5, rz: 6 },
      };
    const neutral = mountPlacement2d(host, child, "component", mount, binding);
    host.articulation = { version: 1, values: { [joint]: 40 } };
    const placement = mountPlacement2d(
      host,
      child,
      "component",
      mount,
      binding,
    );
    expect(placement).not.toEqual(neutral);
    const adjustment = bindingAdjust2d(
      host,
      child,
      "component",
      mount,
      placement,
    );
    expect(adjustment.dx).toBeCloseTo(12);
    expect(adjustment.dy).toBeCloseTo(-8);
    const spatial = mountPose3d(host.pose3d, 1, mount, binding, host),
      inverse = bindingAdjust3d(host.pose3d, mount, spatial, host);
    for (const key of ["x", "y", "z", "rx", "ry", "rz"] as const)
      expect(inverse[key]).toBeCloseTo(binding.adjust3d[key]);
    const p = createProject();
    p.vehicle = null;
    delete host.pose3d;
    p.items = [host, { ...child, mount: binding }];
    const next = applyCommand(p, {
      type: "setRobotJoint",
      id: host.id,
      controlId: joint,
      value: 60,
    });
    expect(next.items[1].pose3d).toBeUndefined();
    expect(next.items[1].x).not.toBe(child.x);
  },
);

import { expect, it } from "vitest";
import { robotAssembly } from "./registry";
import { evaluateRobot } from "./kinematics";
import { solidFaces } from "./primitives";
import {
  cross,
  dot,
  normalize,
  subtract,
  transformPoint,
  inverseFrame,
} from "./math";
import type { Vec3, RobotPart, Frame } from "./types";
import legacy from "./legacy-rigs.fixture.json";
// Convex solids must actually contain the joint, not merely overlap in a bounding box.
function contains(part: RobotPart, frame: Frame, point: Vec3) {
  const local = transformPoint(inverseFrame(frame), point);
  return part.solids.some((s) =>
    solidFaces(s).every((face) => {
      const n = normalize(
        cross(subtract(face[1], face[0]), subtract(face[2], face[0])),
      );
      return dot(n, subtract(local, face[0])) <= 1e-7;
    }),
  );
}
it("retains released part frames and joint contracts so saved poses and mounts do not jump", () => {
  for (const [asset, old] of Object.entries(legacy)) {
    const r = robotAssembly(asset)!;
    expect(r.controls).toEqual(old.controls);
    expect(
      r.parts.map((p) => ({
        id: p.id,
        parentId: p.parentId,
        rest: p.rest,
        drives: p.drives,
      })),
    ).toEqual(old.parts);
  }
});
it("keeps parent and child material at every humanoid joint in neutral and bent poses", () => {
  const r = robotAssembly("humanoid")!;
  for (const values of [
    {},
    Object.fromEntries(r.controls.map((c) => [c.id, c.max])),
    Object.fromEntries(r.controls.map((c) => [c.id, c.min])),
  ]) {
    const e = evaluateRobot(r, { version: 1, values });
    for (const part of r.parts.filter((p) => p.parentId)) {
      const frame = e.frames.get(part.id)!,
        parent = r.parts.find((p) => p.id === part.parentId)!;
      expect(
        contains(part, frame, frame.position),
        `${part.id} has a floating joint`,
      ).toBe(true);
      expect(
        contains(parent, e.frames.get(parent.id)!, frame.position),
        `${part.id} is disconnected from ${parent.id}`,
      ).toBe(true);
    }
  }
});

it("keeps the dog and arm joints connected through their ranges", () => {
  for (const asset of ["robotdog", "robotarm", "robotichand"]) {
    const r = robotAssembly(asset)!;
    for (const values of [
      {},
      Object.fromEntries(r.controls.map((c) => [c.id, c.max])),
      Object.fromEntries(r.controls.map((c) => [c.id, c.min])),
    ]) {
      const e = evaluateRobot(r, { version: 1, values });
      for (const part of r.parts.filter((p) => p.parentId)) {
        const frame = e.frames.get(part.id)!,
          parent = r.parts.find((p) => p.id === part.parentId)!;
        expect(
          contains(part, frame, frame.position),
          `${asset}/${part.id} floating joint`,
        ).toBe(true);
        expect(
          contains(parent, e.frames.get(parent.id)!, frame.position),
          `${asset}/${part.id} parent gap`,
        ).toBe(true);
      }
    }
  }
});

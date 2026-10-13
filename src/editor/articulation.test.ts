import { expect, it } from "vitest";
import { createProject, makeComponent } from "../model/projects";
import { applyCommand } from "./commands";
import { createHistory, record, undo, redo } from "./history";
it("edits clamped joints, resets them, duplicates them and retains undo history", () => {
  const p = createProject(),
    r = makeComponent("humanoid", { x: 0, y: 0 });
  p.items = [r];
  const posed = applyCommand(p, {
    type: "setRobotJoint",
    id: r.id,
    controlId: "left-elbow.flexion",
    value: 200,
  });
  expect(posed.items[0]).toMatchObject({
    articulation: { version: 1, values: { "left-elbow.flexion": 140 } },
  });
  for (const value of [NaN, Infinity])
    expect(
      applyCommand(posed, {
        type: "setRobotJoint",
        id: r.id,
        controlId: "left-elbow.flexion",
        value,
      }),
    ).toBe(posed);
  expect(
    applyCommand(posed, {
      type: "setRobotJoint",
      id: r.id,
      controlId: "bad",
      value: 1,
    }),
  ).toBe(posed);
  const history = record(createHistory(p), posed);
  expect(undo(history).present).toBe(p);
  expect(redo(undo(history)).present).toBe(posed);
  expect(
    applyCommand(posed, { type: "duplicate", id: r.id }).items[1],
  ).toMatchObject({
    articulation: { version: 1, values: { "left-elbow.flexion": 140 } },
  });
  expect(
    applyCommand(posed, { type: "resetRobotPose", id: r.id }).items[0],
  ).not.toHaveProperty("articulation");
  const locked = {
    ...posed,
    items: posed.items.map((i) => ({ ...i, locked: true })),
  };
  expect(
    applyCommand(locked, {
      type: "setRobotJoint",
      id: r.id,
      controlId: "left-elbow.flexion",
      value: 20,
    }),
  ).toBe(locked);
});

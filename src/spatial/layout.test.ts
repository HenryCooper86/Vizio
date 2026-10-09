import { expect, it } from "vitest";
import { createProject, makeComponent } from "../model/projects";
import { initializeSpatial, poseFor } from "./layout";
import { applyCommand } from "../editor/commands";
import { createTemplate, TEMPLATES } from "../model/templates";
import { parseProject } from "../model/schema";
import { createHistory, record, undo } from "../editor/history";
it("initializes spatial poses once and retains diagram coordinates", () => {
  const p = createProject();
  p.items = [makeComponent("lidar", { x: 500, y: 300 })];
  const q = initializeSpatial(p);
  const pose = poseFor(q.items[0], q);
  expect(pose.y).toBe(1.65);
  expect(q.items[0].x).toBe(500);
  const moved = applyCommand(q, {
    type: "spatial",
    id: q.items[0].id,
    pose: { ...pose, y: 2 },
  });
  expect(moved.items[0].x).toBe(500);
  expect(moved.items[0].pose3d?.y).toBe(2);
  expect(initializeSpatial(moved)).toEqual(moved);
  expect(undo(record(createHistory(q), moved)).present).toEqual(q);
});
it.each(TEMPLATES)("creates an independent valid $name template", ({ id }) => {
  const a = createTemplate(id),
    b = createTemplate(id);
  expect(a.id).not.toBe(b.id);
  expect(parseProject(a)).toEqual(a);
  expect(a.items.length).toBeGreaterThan(4);
});

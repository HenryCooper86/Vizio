import { expect, it } from "vitest";
import { createProject, makeComponent } from "./projects";
import { parseProject } from "./schema";
import { createRepository } from "../storage/repository";
it("round-trips a bounded pose while rejecting mismatched controls and versions", () => {
  const p = createProject(),
    robot = makeComponent("humanoid", { x: 0, y: 0 });
  const value = { version: 1, values: { "left-elbow.flexion": 60 } };
  const parsed = parseProject({
    ...p,
    items: [{ ...robot, articulation: value }],
  });
  expect(parsed.items[0]).toMatchObject({ articulation: value });
  expect(parsed.schemaVersion).toBe(4);
  for (const articulation of [
    { version: 2, values: {} },
    { version: 1, values: { "wrist.pitch": 45 } },
    { version: 1, values: { "left-elbow.flexion": NaN } },
    JSON.parse('{"version":1,"values":{"__proto__":3}}'),
  ])
    expect(() =>
      parseProject({ ...p, items: [{ ...robot, articulation }] }),
    ).toThrow();
  expect(() => parseProject({ ...p, schemaVersion: 99 })).toThrow(/newer/i);
});
it("preserves a v3 project and its backup before saving the upgraded document", () => {
  const p = createProject(),
    robot = makeComponent("robotarm", { x: 25, y: 40 });
  p.items = [robot];
  const v3 = { ...p, schemaVersion: 3 },
    raw = JSON.stringify(v3),
    repo = createRepository(localStorage);
  localStorage.setItem("vizio.project." + p.id, raw);
  const parsed = parseProject(v3);
  expect(parsed).toEqual({ ...v3, schemaVersion: 4 });
  repo.save(parsed, raw);
  expect(localStorage.getItem("vizio.backup.v3." + p.id)).toBe(raw);
  repo.save({ ...parsed, name: "Changed" });
  expect(localStorage.getItem("vizio.backup.v3." + p.id)).toBe(raw);
});

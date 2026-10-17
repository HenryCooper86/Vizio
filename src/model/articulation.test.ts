import { expect, it } from "vitest";
import { IDBFactory } from "fake-indexeddb";
import { createProject, makeComponent } from "./projects";
import { parseProject } from "./schema";
import { createProjectRepository } from "../storage/repository";
it("round-trips a bounded pose while rejecting mismatched controls and versions", () => {
  const p = createProject(),
    robot = makeComponent("humanoid", { x: 0, y: 0 });
  const value = { version: 1, values: { "left-elbow.flexion": 60 } };
  const parsed = parseProject({
    ...p,
    items: [{ ...robot, articulation: value }],
  });
  expect(parsed.items[0]).toMatchObject({ articulation: value });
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
it("preserves a v3 legacy record and its backup when migrating", async () => {
  const p = createProject(),
    robot = makeComponent("robotarm", { x: 25, y: 40 });
  p.items = [robot];
  const v3 = { ...p, schemaVersion: 3 },
    raw = JSON.stringify(v3);
  localStorage.setItem("vizio.project." + p.id, raw);
  const repository = createProjectRepository(new IDBFactory(), localStorage);
  const migrated = await repository.load(p.id);
  expect(migrated?.project).toEqual(parseProject(v3));
  expect(localStorage.getItem("vizio.project." + p.id)).toBe(raw);
  expect(await repository.backupKeys()).toEqual(["vizio.project." + p.id]);
  await repository.save({ ...p, name: "Changed" });
  expect(await repository.backupKeys()).toEqual(["vizio.project." + p.id]);
});

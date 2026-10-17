import { expect, it } from "vitest";
import { IDBFactory } from "fake-indexeddb";
import { createProject, makeComponent } from "./projects";
import { parseProject } from "./schema";
import { applyCommand } from "../editor/commands";
import { createProjectRepository } from "../storage/repository";
it("upgrades a v1 document without dropping its items", () => {
  const p = createProject();
  p.items = [makeComponent("camera", { x: 12, y: 30 })];
  const { schemaVersion: _v, groups: _g, ...legacy } = p;
  const parsed = parseProject({ ...legacy, schemaVersion: 1 });
  expect(parsed).toMatchObject({
    ...legacy,
    items: p.items,
    groups: [],
  });
});
it("preserves the raw legacy record in the backup store when migrating", async () => {
  const p = createProject();
  const raw = JSON.stringify({ ...p, schemaVersion: 1 });
  localStorage.setItem(`vizio.project.${p.id}`, raw);
  const repository = createProjectRepository(new IDBFactory(), localStorage);
  const migrated = await repository.load(p.id);
  expect(migrated?.project).toEqual(parseProject({ ...p, schemaVersion: 1 }));
  // The pre-migration bytes survive both in the backup store and locally.
  expect(await repository.backupKeys()).toEqual([`vizio.project.${p.id}`]);
  expect(localStorage.getItem(`vizio.project.${p.id}`)).toBe(raw);
});
it("imports a v2 record and keeps saving it after migration", async () => {
  const p = createProject();
  const v2 = JSON.stringify({
    ...p,
    schemaVersion: 2,
    connections: [],
  });
  localStorage.setItem(`vizio.project.${p.id}`, v2);
  const repository = createProjectRepository(new IDBFactory(), localStorage);
  await repository.save({ ...p, name: "Edited after migration" });
  expect((await repository.load(p.id))?.project.name).toBe(
    "Edited after migration",
  );
  expect(await repository.backupKeys()).toEqual([`vizio.project.${p.id}`]);
});
it("rejects dangling group memberships and invalid spatial values", () => {
  const p = createProject();
  const c = makeComponent("camera", { x: 0, y: 0 });
  expect(() =>
    parseProject({ ...p, items: [{ ...c, groupId: "missing" }] }),
  ).toThrow();
  expect(() =>
    parseProject({
      ...p,
      items: [
        { ...c, pose3d: { x: NaN, y: 1, z: 0, rx: 0, ry: 0, rz: 0, scale: 1 } },
      ],
    }),
  ).toThrow();
});
it("groups and moves unlocked objects with one document command", () => {
  let p = createProject();
  const a = makeComponent("camera", { x: 10, y: 20 });
  const b = { ...makeComponent("radar", { x: 30, y: 40 }), locked: true };
  const c = makeComponent("ecu", { x: 60, y: 20 });
  p.items = [a, b, c];
  p = applyCommand(p, { type: "group", ids: [a.id, b.id, c.id], name: "Perception" });
  expect(p.items[1]).toEqual(b);
  expect(p.groups).toHaveLength(1);
  expect(p.items[0].groupId).toBe(p.groups[0].id);
  const moved = applyCommand(p, {
    type: "moveMany",
    ids: [a.id, b.id],
    dx: 50,
    dy: 10,
  });
  expect(moved.items[0].x).toBe(60);
  expect(moved.items[1].x).toBe(30);
  expect(parseProject(moved)).toEqual(moved);
});
it("duplicating a group remaps internal connections and preserves originals", () => {
  let p = createProject();
  const a = makeComponent("camera", { x: 10, y: 20 });
  const b = makeComponent("ecu", { x: 100, y: 20 });
  p.items = [a, b];
  p = applyCommand(p, { type: "connect", source: a.id, target: b.id });
  p = applyCommand(p, { type: "group", ids: [a.id, b.id], name: "Perception" });
  p = applyCommand(p, { type: "duplicateMany", ids: [a.id, b.id] });
  expect(p.items).toHaveLength(4);
  expect(p.groups).toHaveLength(2);
  expect(p.connections).toHaveLength(2);
  expect(p.connections[1].source).not.toBe(a.id);
  expect(parseProject(p)).toEqual(p);
});

it("ungroup preserves locked membership and its referenced group", () => {
  let p = createProject();
  const a = makeComponent("camera", { x: 10, y: 20 });
  const b = makeComponent("ecu", { x: 100, y: 20 });
  p.items = [a, b];
  p = applyCommand(p, { type: "group", ids: [a.id, b.id], name: "Perception" });
  p.items[1] = { ...p.items[1], locked: true };
  const locked = p.items[1];
  const next = applyCommand(p, { type: "ungroup", ids: [a.id, b.id] });
  expect(next.items[0].groupId).toBeUndefined();
  expect(next.items[1]).toEqual(locked);
  expect(next.groups).toEqual(p.groups);
  expect(parseProject(next)).toEqual(next);
});

import { expect, it } from "vitest";
import { createProject, makeComponent } from "./projects";
import { parseProject } from "./schema";
import { applyCommand } from "../editor/commands";
import { createRepository } from "../storage/repository";
it("upgrades a v1 document without dropping its items", () => {
  const p = createProject();
  const { groups: _, ...legacy } = p;
  const old = { ...legacy, schemaVersion: 1 };
  expect(parseProject(old)).toEqual({ ...old, schemaVersion: 3, groups: [] });
});
it("preserves the legacy local record before the first v2 save", () => {
  const p = createProject();
  const { groups: _, ...legacy } = p;
  const old = JSON.stringify({ ...legacy, schemaVersion: 1 });
  localStorage.setItem(`vizio.project.${p.id}`, old);
  createRepository(localStorage).save(p, old);
  expect(localStorage.getItem(`vizio.backup.v1.${p.id}`)).toBe(old);
});
it("preserves a v2 record before the first v3 save", () => {
  const p = createProject();
  const { groups: _, ...core } = p;
  const v2 = JSON.stringify({
    ...core,
    schemaVersion: 2,
    connections: [],
  });
  localStorage.setItem(`vizio.project.${p.id}`, v2);
  createRepository(localStorage).save(p, v2);
  expect(localStorage.getItem(`vizio.backup.v2.${p.id}`)).toBe(v2);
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

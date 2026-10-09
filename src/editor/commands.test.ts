import { it, expect } from "vitest";
import { applyCommand } from "./commands";
import {
  createProject,
  createStarterProject,
  makeComponent,
  makeNote,
} from "../model/projects";
import { parseProject } from "../model/schema";
it("removes attached edges when an endpoint is deleted", () => {
  const p = createStarterProject(),
    id = p.connections[0].source;
  const n = applyCommand(p, { type: "delete", id });
  expect(n.items.some((i) => i.id === id)).toBe(false);
  expect(n.connections.some((e) => e.source === id || e.target === id)).toBe(
    false,
  );
  expect(p.items.some((i) => i.id === id)).toBe(true);
});
it("duplicates a component with fresh identity and no additional edges", () => {
  const p = createStarterProject(),
    id = p.items[0].id,
    n = applyCommand(p, { type: "duplicate", id });
  expect(n.items).toHaveLength(p.items.length + 1);
  expect(n.items.at(-1)!.id).not.toBe(id);
  expect(n.connections).toEqual(p.connections);
});
it("protects locked geometry and allows unlocking", () => {
  const p = createProject(),
    id = p.vehicle!.id;
  expect(applyCommand(p, { type: "patch", id, patch: { x: 80 } })).toBe(p);
  expect(applyCommand(p, { type: "delete", id })).toBe(p);
  const n = applyCommand(p, { type: "patch", id, patch: { locked: false } });
  expect(
    applyCommand(n, { type: "patch", id, patch: { x: 80 } }).vehicle!.x,
  ).toBe(80);
});
it("preserves placed parts when changing vehicle and view", () => {
  const p = createStarterProject(),
    n = applyCommand(p, { type: "setVehicle", asset: "drone", view: "side" });
  expect(n.items).toEqual(p.items);
  expect(n.vehicle!.asset).toBe("drone");
  expect(n.vehicle!.view).toBe("side");
});
it("rejects non-finite edits and clamps dimensions", () => {
  let p = createProject();
  const c = makeComponent("camera", { x: 0, y: 0 });
  p.items = [c];
  expect(applyCommand(p, { type: "patch", id: c.id, patch: { x: NaN } })).toBe(
    p,
  );
  const n = applyCommand(p, { type: "patch", id: c.id, patch: { width: -20 } });
  expect(n.items[0].width).toBe(8);
  expect(parseProject(n)).toEqual(n);
});
it("connects only distinct existing components", () => {
  const p = createProject(),
    a = makeComponent("camera", { x: 0, y: 0 }),
    b = makeComponent("ecu", { x: 100, y: 0 }),
    note = makeNote({ x: 0, y: 100 });
  p.items = [a, b, note];
  expect(
    applyCommand(p, { type: "connect", source: a.id, target: note.id }),
  ).toBe(p);
  expect(applyCommand(p, { type: "connect", source: a.id, target: a.id })).toBe(
    p,
  );
  expect(
    applyCommand(p, { type: "connect", source: a.id, target: b.id })
      .connections,
  ).toHaveLength(1);
});
it("uses view-specific proportions while retaining center and component placement", () => {
  const p = createStarterProject(),
    v = p.vehicle!;
  const n = applyCommand(p, { type: "setVehicle", asset: "car", view: "side" });
  expect(n.vehicle!.width).toBe(430);
  expect(n.vehicle!.height).toBe(220);
  expect(n.vehicle!.x + n.vehicle!.width / 2).toBe(v.x + v.width / 2);
  expect(n.items).toEqual(p.items);
  const plane = applyCommand(n, {
    type: "setVehicle",
    asset: "airplane",
    view: "top",
  });
  expect(plane.vehicle!.width).toBe(480);
  expect(plane.vehicle!.height).toBe(480);
  expect(plane.vehicle!.label).toBe("Airplane");
});

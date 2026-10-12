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
  expect(n.vehicle!.asset).toBe("drone");
  expect(n.vehicle!.view).toBe("side");
  // Free parts stay exactly where they were; the roof-mounted lidar detaches
  // in place because the platform type changed.
  const lidar = p.items[0];
  const detached = n.items[0] as ComponentItem;
  expect(detached.mount).toBeUndefined();
  expect(detached.x).toBeCloseTo(lidar.x);
  expect(detached.y).toBeCloseTo(lidar.y);
  for (const item of n.items.slice(1))
    expect(item).toEqual(p.items.find((i) => i.id === item.id));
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
it("allows separate power and data links between the same components", () => {
  const p = createProject();
  const a = makeComponent("ecu", { x: 0, y: 0 });
  const b = makeComponent("ivi", { x: 200, y: 0 });
  p.items = [a, b];
  const data = applyCommand(p, {
    type: "connect",
    source: a.id,
    target: b.id,
    kind: "data",
    sourcePort: "can",
    targetPort: "can",
    technology: "CAN",
  });
  const power = applyCommand(data, {
    type: "connect",
    source: a.id,
    target: b.id,
    kind: "power",
    sourcePort: "power-in",
    targetPort: "power-in",
  });
  expect(power.connections).toHaveLength(2);
  expect(parseProject(power)).toEqual(power);
  expect(
    applyCommand(power, {
      type: "connect",
      source: a.id,
      target: b.id,
      kind: "data",
      sourcePort: "can",
      targetPort: "can",
      technology: "CAN",
    }),
  ).toBe(power);
});
it("reconnects an existing wire without replacing its identity or presentation", () => {
  const p = createProject();
  const a = makeComponent("camera", { x: 0, y: 0 });
  const b = makeComponent("ecu", { x: 200, y: 0 });
  const c = makeComponent("ivi", { x: 400, y: 0 });
  p.items = [a, b, c];
  const linked = applyCommand(p, {
    type: "connect",
    source: a.id,
    target: b.id,
    kind: "data",
    sourcePort: "video",
    targetPort: "can",
  });
  const wire = linked.connections[0];
  const next = applyCommand(linked, {
    type: "patchConnection",
    id: wire.id,
    patch: { target: c.id, targetPort: "can" },
  } as Parameters<typeof applyCommand>[1]);
  expect(next.connections[0]).toEqual({ ...wire, target: c.id });
  expect(undo(record(createHistory(linked), next)).present).toEqual(linked);
  expect(
    applyCommand(next, {
      type: "patchConnection",
      id: wire.id,
      patch: { target: a.id },
    } as Parameters<typeof applyCommand>[1]),
  ).toBe(next);
});
it("uses view-specific proportions while retaining center and free placement", () => {
  const p = createStarterProject(),
    v = p.vehicle!;
  const n = applyCommand(p, { type: "setVehicle", asset: "car", view: "side" });
  expect(n.vehicle!.width).toBe(430);
  expect(n.vehicle!.height).toBe(220);
  expect(n.vehicle!.x + n.vehicle!.width / 2).toBe(v.x + v.width / 2);
  // The roof binding survives the view switch and repositions the lidar.
  expect((n.items[0] as ComponentItem).mount?.mountId).toBe("roof");
  expect(n.items[0].y).not.toBe(p.items[0].y);
  for (const item of n.items.slice(1))
    expect(item).toEqual(p.items.find((i) => i.id === item.id));
  const plane = applyCommand(n, {
    type: "setVehicle",
    asset: "airplane",
    view: "top",
  });
  expect(plane.vehicle!.width).toBe(480);
  expect(plane.vehicle!.height).toBe(480);
  expect(plane.vehicle!.label).toBe("Airplane");
});
import { createTemplate } from "../model/templates";
import { createHistory, record, undo } from "./history";
import type { ComponentItem } from "../model/types";
import type { Project } from "../model/types";

function helmetProject() {
  const p = createTemplate("helmet");
  const helmet = p.items.find(
    (i): i is ComponentItem =>
      i.kind === "component" && i.asset === "motorcyclehelmet",
  )!;
  const camera = p.items.find(
    (i): i is ComponentItem =>
      i.kind === "component" && i.asset === "microcamera",
  )!;
  return { p, helmet, camera };
}
it("binds a camera to a helmet mount and follows host edits in one undo entry", () => {
  const { p, helmet } = helmetProject();
  const fresh = makeComponent("microcamera", { x: 900, y: 500 });
  let doc = applyCommand(p, { type: "add", item: fresh });
  doc = applyCommand(doc, {
    type: "mount",
    id: fresh.id,
    hostId: helmet.id,
    mountId: "right",
  });
  const bound = doc.items.find((i) => i.id === fresh.id) as ComponentItem;
  expect(bound.mount?.mountId).toBe("right");
  expect(bound.x).not.toBe(900);
  const moved = applyCommand(doc, {
    type: "patch",
    id: helmet.id,
    patch: { x: helmet.x + 120 },
  });
  const followed = moved.items.find((i) => i.id === fresh.id) as ComponentItem;
  expect(followed.x - bound.x).toBeCloseTo(120);
  expect(followed.mount?.mountId).toBe("right");
  expect(undo(record(createHistory(doc), moved)).present).toEqual(doc);
});
it("rejects occupied mounts and foreign components", () => {
  const { p, helmet, camera } = helmetProject();
  const intruder = makeComponent("microcamera", { x: 0, y: 0 });
  let doc = applyCommand(p, { type: "add", item: intruder });
  expect(
    applyCommand(doc, {
      type: "mount",
      id: intruder.id,
      hostId: helmet.id,
      mountId: "front",
    }),
  ).toBe(doc);
  const wheel = makeComponent("wheel", { x: 0, y: 0 });
  doc = applyCommand(doc, { type: "add", item: wheel });
  expect(
    applyCommand(doc, {
      type: "mount",
      id: wheel.id,
      hostId: helmet.id,
      mountId: "top",
    }),
  ).toBe(doc);
  expect(camera.mount?.mountId).toBe("front");
});
it("detaches in place and keeps the derived position", () => {
  const { p, camera } = helmetProject();
  const detached = applyCommand(p, { type: "detach", id: camera.id });
  const free = detached.items.find((i) => i.id === camera.id) as ComponentItem;
  expect(free.mount).toBeUndefined();
  expect(free.x).toBeCloseTo(camera.x);
  expect(free.y).toBeCloseTo(camera.y);
  expect(parseProject(detached)).toEqual(detached);
});
it("turns drags of mounted items into clamped adjustments", () => {
  const { p, camera } = helmetProject();
  const nudged = applyCommand(p, {
    type: "patch",
    id: camera.id,
    patch: { x: camera.x + 30, y: camera.y - 12 },
  });
  const item = nudged.items.find((i) => i.id === camera.id) as ComponentItem;
  expect(item.x).toBeCloseTo(camera.x + 30);
  expect(item.y).toBeCloseTo(camera.y - 12);
  expect(item.mount?.adjust2d?.dx).toBeCloseTo(30);
  const clamped = applyCommand(p, {
    type: "patch",
    id: camera.id,
    patch: { x: camera.x + 60000 },
  });
  const far = clamped.items.find((i) => i.id === camera.id) as ComponentItem;
  expect(far.mount?.adjust2d?.dx).toBeLessThanOrEqual(2000);
  expect(far.x).toBeLessThanOrEqual(100000);
});
it("moves a host and child together with their relative placement intact", () => {
  const { p, helmet, camera } = helmetProject();
  const moved = applyCommand(p, {
    type: "moveMany",
    ids: [helmet.id, camera.id],
    dx: 60,
    dy: 25,
  });
  const host = moved.items.find((i) => i.id === helmet.id) as ComponentItem;
  const child = moved.items.find((i) => i.id === camera.id) as ComponentItem;
  expect(host.x).toBeCloseTo(helmet.x + 60);
  expect(child.x - camera.x).toBeCloseTo(60);
  expect(child.y - camera.y).toBeCloseTo(25);
});
it("detaches bound items when their host is deleted", () => {
  const { p, helmet, camera } = helmetProject();
  helmet.locked = false;
  const after = applyCommand(p, { type: "delete", id: helmet.id });
  const orphan = after.items.find((i) => i.id === camera.id) as ComponentItem;
  expect(after.items.some((i) => i.id === helmet.id)).toBe(false);
  expect(orphan.mount).toBeUndefined();
  expect(orphan.x).toBeCloseTo(camera.x);
  expect(parseProject(after)).toEqual(after);
});
it("keeps bindings across view switches and detaches on platform change", () => {
  const p = createStarterProject();
  const lidar = p.items[0] as ComponentItem;
  expect(lidar.mount?.mountId).toBe("roof");
  const side = applyCommand(p, {
    type: "setVehicle",
    asset: "car",
    view: "side",
  });
  expect((side.items[0] as ComponentItem).mount?.mountId).toBe("roof");
  expect(side.items[0].x).not.toBe(p.items[0].x);
  const drone = applyCommand(side, {
    type: "setVehicle",
    asset: "drone",
    view: "top",
  });
  expect((drone.items[0] as ComponentItem).mount).toBeUndefined();
  expect(drone.items[0].x).toBeCloseTo(side.items[0].x);
  expect(parseProject(drone)).toEqual(drone);
});
it("duplicates mounted items as free copies", () => {
  const { p, camera } = helmetProject();
  const after = applyCommand(p, { type: "duplicate", id: camera.id });
  const copy = after.items.at(-1) as ComponentItem;
  expect(copy.mount).toBeUndefined();
  expect(copy.x).toBeCloseTo(camera.x + 24);
});
it("validates connection kinds, mediums, and ports", () => {
  const { p, camera } = helmetProject();
  const battery = p.items.find(
    (i): i is ComponentItem =>
      i.kind === "component" && i.asset === "compactbattery",
  )!;
  const imu = p.items.find(
    (i): i is ComponentItem => i.kind === "component" && i.asset === "imu",
  )!;
  expect(
    applyCommand(p, {
      type: "connect",
      source: battery.id,
      target: camera.id,
      kind: "power",
      technology: "Carrier pigeon",
    }),
  ).toBe(p);
  expect(
    applyCommand(p, {
      type: "connect",
      source: battery.id,
      target: camera.id,
      kind: "power",
      sourcePort: "video",
    }),
  ).toBe(p);
  const wired = applyCommand(p, {
    type: "connect",
    source: imu.id,
    target: camera.id,
    kind: "data",
    technology: "MIPI CSI-2",
  });
  expect(wired.connections.at(-1)!.kind).toBe("data");
  const edge = wired.connections.at(-1)!;
  const patched = applyCommand(wired, {
    type: "patchConnection",
    id: edge.id,
    patch: { kind: "power" as const },
  });
  const changed = patched.connections.find((e) => e.id === edge.id)!;
  expect(changed.kind).toBe("power");
  expect(changed.technology).toBeUndefined();
  expect(parseProject(patched)).toEqual(patched);
});

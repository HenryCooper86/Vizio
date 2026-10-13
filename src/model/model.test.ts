import { describe, it, expect } from "vitest";
import {
  createProject,
  createStarterProject,
  makeComponent,
  cloneImportedProject,
} from "./projects";
import { createTemplate } from "./templates";
import { parseProject } from "./schema";
import { searchAssets } from "../assets/catalog";
import type { ComponentItem, Project } from "./types";

function component(p: Project, asset: string): ComponentItem {
  return p.items.find(
    (i): i is ComponentItem => i.kind === "component" && i.asset === asset,
  )!;
}
describe("project boundaries", () => {
  it("round-trips a starter and rejects dangling references", () => {
    const p = createStarterProject();
    expect(parseProject(JSON.parse(JSON.stringify(p)))).toEqual(p);
    p.connections.push({
      id: "bad",
      source: "missing",
      target: "also-missing",
      kind: "data",
      label: "",
      arrow: true,
      color: "#246BCE",
    });
    expect(() => parseProject(p)).toThrow();
  });
  it("rejects duplicate identities", () => {
    const p = createProject();
    const c = makeComponent("camera", { x: 10, y: 20 });
    p.items = [c, { ...c }];
    expect(() => parseProject(p)).toThrow();
  });
  it.each([Infinity, NaN, 100001])("rejects invalid coordinate %s", (x) => {
    const p = createProject();
    p.items = [{ ...makeComponent("camera", { x: 10, y: 20 }), x }];
    expect(() => parseProject(p)).toThrow();
  });
  it("rejects unknown assets, schema versions and missing fields", () => {
    const p = createProject();
    expect(() => parseProject({ ...p, schemaVersion: 99 })).toThrow();
    expect(() => parseProject({ id: "only" })).toThrow();
    expect(() =>
      parseProject({
        ...p,
        items: [
          { ...makeComponent("camera", { x: 0, y: 0 }), asset: "unknown" },
        ],
      }),
    ).toThrow();
  });
  it("rejects overlong text, invalid colors and coverage on a wheel", () => {
    const p = createProject();
    expect(() => parseProject({ ...p, name: "a".repeat(121) })).toThrow();
    expect(() =>
      parseProject({
        ...p,
        items: [
          {
            ...makeComponent("wheel", { x: 0, y: 0 }),
            color: "url(https://example.com)",
          },
        ],
      }),
    ).toThrow();
    expect(() =>
      parseProject({
        ...p,
        items: [
          {
            ...makeComponent("wheel", { x: 0, y: 0 }),
            coverage: { visible: true, radius: 100, angle: 90 },
          },
        ],
      }),
    ).toThrow();
  });
  it("imports a fresh identity without changing its source", () => {
    const p = createStarterProject();
    const imported = cloneImportedProject(p);
    expect(imported.id).not.toBe(p.id);
    expect(imported.items).toEqual(p.items);
    expect(parseProject(imported)).toEqual(imported);
  });
  it("finds aliases and honors categories", () => {
    expect(searchAssets("infotainment", "all").map((a) => a.id)).toEqual([
      "ivi",
    ]);
    expect(searchAssets("vision", "sensors").map((a) => a.id)).toContain(
      "camera",
    );
    expect(searchAssets("camera", "power")).toEqual([]);
  });
  it("round-trips mounted and typed connections in version 3", () => {
    const p = createTemplate("helmet");
    expect(p.schemaVersion).toBe(4);
    expect(parseProject(JSON.parse(JSON.stringify(p)))).toEqual(p);
    const camera = component(p, "microcamera");
    expect(camera.mount?.mountId).toBe("front");
    expect(p.connections.every((e) => e.kind === "power")).toBe(true);
    expect(p.connections[0].technology).toBe("12 V DC");
  });
  it("normalizes legacy documents to version 4 data connections", () => {
    const legacy = JSON.parse(JSON.stringify(createStarterProject()));
    legacy.schemaVersion = 2;
    for (const edge of legacy.connections) delete edge.kind;
    const parsed = parseProject(legacy);
    expect(parsed.schemaVersion).toBe(4);
    expect(parsed.connections.every((e) => e.kind === "data")).toBe(true);
    legacy.schemaVersion = 1;
    expect(parseProject(legacy).schemaVersion).toBe(4);
  });
  it("recomputes stale mount caches at parse time", () => {
    const p = createTemplate("helmet");
    const camera = component(p, "microcamera");
    const stale = JSON.parse(JSON.stringify(p));
    const staleCamera = stale.items.find(
      (i: { asset: string }) => i.asset === "microcamera",
    );
    staleCamera.x = 99999;
    staleCamera.y = -99999;
    const parsed = parseProject(stale);
    const parsedCamera = component(parsed, "microcamera");
    expect(parsedCamera.x).toBeCloseTo(camera.x);
    expect(parsedCamera.y).toBeCloseTo(camera.y);
    expect(parsedCamera.x).not.toBe(99999);
  });
  it("rejects invalid wiring and mount bindings", () => {
    const p = createTemplate("helmet");
    const camera = component(p, "microcamera");
    const battery = component(p, "compactbattery");
    const edge = { ...p.connections[0] };
    expect(() =>
      parseProject({ ...p, connections: [{ ...edge, kind: "wat" as never }] }),
    ).toThrow();
    expect(() =>
      parseProject({
        ...p,
        connections: [{ ...edge, kind: "power", technology: "Carrier pigeon" }],
      }),
    ).toThrow();
    expect(() =>
      parseProject({
        ...p,
        connections: [
          { ...edge, kind: "power", sourcePort: "video" as never },
        ],
      }),
    ).toThrow();
    expect(() =>
      parseProject({
        ...p,
        items: p.items.map((i) =>
          i.id === camera.id ? { ...i, mount: { hostId: "ghost", mountId: "front" } } : i,
        ),
      }),
    ).toThrow();
    expect(() =>
      parseProject({
        ...p,
        items: p.items.map((i) =>
          i.id === battery.id
            ? { ...i, mount: { hostId: camera.mount!.hostId, mountId: "front" } }
            : i,
        ),
      }),
    ).toThrow();
    const wheel = makeComponent("wheel", { x: 0, y: 0 });
    wheel.mount = { hostId: camera.mount!.hostId, mountId: "front" };
    expect(() => parseProject({ ...p, items: [...p.items, wheel] })).toThrow();
  });
  it("keeps starter mounts and wiring valid", () => {
    const p = createStarterProject();
    const lidar = component(p, "lidar");
    expect(lidar.mount?.mountId).toBe("roof");
    expect(lidar.mount?.hostId).toBe(p.vehicle!.id);
    expect(p.connections[0].technology).toBe("Ethernet");
    expect(parseProject(p)).toEqual(p);
  });
});

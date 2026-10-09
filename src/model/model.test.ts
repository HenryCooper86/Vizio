import { describe, it, expect } from "vitest";
import {
  createProject,
  createStarterProject,
  makeComponent,
  cloneImportedProject,
} from "./projects";
import { parseProject } from "./schema";
import { searchAssets } from "../assets/catalog";
describe("project boundaries", () => {
  it("round-trips a starter and rejects dangling references", () => {
    const p = createStarterProject();
    expect(parseProject(JSON.parse(JSON.stringify(p)))).toEqual(p);
    p.connections.push({
      id: "bad",
      source: "missing",
      target: "also-missing",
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
});

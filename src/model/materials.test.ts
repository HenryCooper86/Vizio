import { describe, expect, it } from "vitest";
import {
  assetMaterialsSchema,
  materialOverrideSchema,
  mergeMaterialOverride,
  withMaterialRegion,
  MAX_MATERIAL_REGIONS,
  type AssetMaterials,
} from "./materials";
import { parseProject } from "./schema";
import {
  cloneImportedProject,
  createProject,
  makeComponent,
  makeNote,
} from "./projects";

describe("material schemas", () => {
  it("accepts semantic and slot regions with strict values", () => {
    const materials = {
      body: { preset: "painted-metal", color: "#C8102E", finish: "polished" },
      "finish:metal": { preset: "steel", finish: "satin" },
      "finish:lamp": { preset: "glass" },
      "slot:0": { color: "#AaBbCc" },
      "slot:9999": { finish: "matte" },
    };
    expect(assetMaterialsSchema.parse(materials)).toEqual(materials);
    expect(materialOverrideSchema.parse({ preset: "rubber" })).toEqual({
      preset: "rubber",
    });
  });

  it("rejects unknown regions, sloppy slots and invalid values", () => {
    const bad = [
      { wheels: { preset: "steel" } },
      { "finish:paint": { preset: "steel" } },
      { "slot:007": { preset: "steel" } },
      { "slot:10000": { preset: "steel" } },
      { "slot:-1": { preset: "steel" } },
      { "slot:1.0": { preset: "steel" } },
      { body: { preset: "wood" } },
      { body: { finish: "glossy" } },
      { body: { color: "#FFF" } },
      { body: { color: "red" } },
      { body: { preset: "steel", gloss: 1 } },
    ];
    for (const entry of bad)
      expect(() => assetMaterialsSchema.parse(entry)).toThrow();
  });

  it("caps saved regions per asset", () => {
    const full = Object.fromEntries(
      Array.from({ length: MAX_MATERIAL_REGIONS + 1 }, (_, i) => [
        `slot:${i}`,
        { preset: "steel" as const },
      ]),
    );
    expect(() => assetMaterialsSchema.parse(full)).toThrow(/at most/);
  });

  it("normalizes empty overrides and maps away", () => {
    expect(assetMaterialsSchema.parse({ body: {} })).toBeUndefined();
    expect(
      assetMaterialsSchema.parse({ body: {}, "slot:3": { preset: "glass" } }),
    ).toEqual({ "slot:3": { preset: "glass" } });
  });
});

describe("material documents", () => {
  it("round-trips saved visuals on vehicles and components", () => {
    const p = createProject("Materials");
    const part = makeComponent("camera", { x: 0, y: 0 });
    p.vehicle!.materials = {
      body: { preset: "painted-metal", color: "#1E90FF" },
    };
    part.materials = { "slot:2": { preset: "glass", finish: "polished" } };
    p.items = [part];
    const restored = parseProject(JSON.parse(JSON.stringify(p)));
    expect(restored.vehicle?.materials).toEqual(p.vehicle!.materials);
    expect(
      restored.items[0].kind === "component" && restored.items[0].materials,
    ).toEqual(part.materials);
    const imported = cloneImportedProject(p);
    expect(imported.vehicle?.materials).toEqual(p.vehicle!.materials);
    expect(
      imported.items[0].kind === "component" && imported.items[0].materials,
    ).toEqual(part.materials);
  });

  it("keeps legacy projects parsing without materials", () => {
    const p = createProject("Legacy");
    const restored = parseProject(JSON.parse(JSON.stringify(p)));
    expect(restored).toEqual(p);
    expect(restored.vehicle?.materials).toBeUndefined();
  });

  it("never accepts materials on notes", () => {
    const p = createProject("Notes stay plain");
    expect(() =>
      parseProject({
        ...p,
        items: [
          { ...makeNote({ x: 0, y: 0 }), materials: { body: { preset: "glass" } } },
        ],
      }),
    ).toThrow();
  });
});

describe("override merging", () => {
  it("merges patches, clears fields and normalizes empties", () => {
    expect(mergeMaterialOverride({ preset: "steel" }, undefined)).toBeUndefined();
    expect(
      mergeMaterialOverride(
        { preset: "steel", finish: "matte" },
        { finish: "satin" },
      ),
    ).toEqual({ preset: "steel", finish: "satin" });
    expect(
      mergeMaterialOverride(
        { preset: "steel", finish: "matte" },
        { finish: undefined },
      ),
    ).toEqual({ preset: "steel" });
    expect(
      mergeMaterialOverride({ preset: "steel" }, { preset: undefined }),
    ).toBeUndefined();
    expect(mergeMaterialOverride(undefined, {})).toBeUndefined();
  });

  it("sets and removes regions without churning unchanged maps", () => {
    const map: AssetMaterials = { body: { preset: "steel" } };
    expect(withMaterialRegion(undefined, "body", { preset: "steel" })).toEqual(
      map,
    );
    expect(withMaterialRegion(map, "body", { preset: "steel" })).toBe(map);
    expect(withMaterialRegion(map, "body", undefined)).toBeUndefined();
    const two: AssetMaterials = {
      body: { preset: "steel" },
      "slot:1": { color: "#101010" },
    };
    expect(withMaterialRegion(two, "slot:1", undefined)).toEqual({
      body: { preset: "steel" },
    });
    expect(withMaterialRegion(two, "slot:9", undefined)).toBe(two);
  });
});

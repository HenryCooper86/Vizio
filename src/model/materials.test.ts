import { describe, expect, it } from "vitest";
import {
  assetMaterialsSchema,
  isRobotMaterialPart,
  materialOverrideSchema,
  mergeMaterialOverride,
  partMaterialsSchema,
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
          {
            ...makeNote({ x: 0, y: 0 }),
            materials: { body: { preset: "glass" } },
          },
        ],
      }),
    ).toThrow();
  });
});

describe("override merging", () => {
  it("merges patches, clears fields and normalizes empties", () => {
    expect(
      mergeMaterialOverride({ preset: "steel" }, undefined),
    ).toBeUndefined();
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

describe("part material schemas", () => {
  it("accepts per-part maps with strict region values", () => {
    const parts = {
      head: { body: { preset: "plastic" as const } },
      "left-upper-arm": {
        "slot:3": { color: "#101010", finish: "matte" as const },
      },
    };
    expect(partMaterialsSchema.parse(parts)).toEqual(parts);
  });

  it("normalizes empty parts and the whole map away", () => {
    expect(partMaterialsSchema.parse({})).toBeUndefined();
    expect(partMaterialsSchema.parse({ head: {} })).toBeUndefined();
    expect(
      partMaterialsSchema.parse({
        head: {},
        torso: { body: { preset: "glass" as const } },
      }),
    ).toEqual({ torso: { body: { preset: "glass" } } });
  });

  it("bounds part keys, part records and regions per part", () => {
    expect(() =>
      partMaterialsSchema.parse({
        ["p".repeat(101)]: { body: { preset: "glass" as const } },
      }),
    ).toThrow();
    const manyParts = Object.fromEntries(
      Array.from({ length: 129 }, (_, i) => [
        `part-${i}`,
        { body: { preset: "steel" as const } },
      ]),
    );
    expect(() => partMaterialsSchema.parse(manyParts)).toThrow(/at most/);
    const manyRegions = Object.fromEntries(
      Array.from({ length: MAX_MATERIAL_REGIONS + 1 }, (_, i) => [
        `slot:${i}`,
        { preset: "steel" as const },
      ]),
    );
    expect(() => partMaterialsSchema.parse({ head: manyRegions })).toThrow(
      /at most/,
    );
  });

  it("accepts 512 saved part regions but rejects a document with one more", () => {
    const project = createProject("Bounded robot materials");
    const robot = makeComponent("humanoid", { x: 0, y: 0 });
    robot.partMaterials = Object.fromEntries(
      ["head", "torso", "pelvis", "left-upper-arm"].map((partId) => [
        partId,
        Object.fromEntries(
          Array.from({ length: 128 }, (_, i) => [
            `slot:${i}`,
            { preset: "steel" as const },
          ]),
        ),
      ]),
    );
    project.items = [robot];
    const saved = parseProject(JSON.parse(JSON.stringify(project))).items[0];
    expect(saved.kind === "component" && saved.partMaterials).toEqual(
      robot.partMaterials,
    );
    robot.partMaterials["right-upper-arm"] = { body: { preset: "steel" } };
    expect(() => parseProject(JSON.parse(JSON.stringify(project)))).toThrow(
      /at most 512/,
    );
  });

  it("recognizes exact authored rig parts", () => {
    expect(isRobotMaterialPart("humanoid", "head")).toBe(true);
    expect(isRobotMaterialPart("humanoid", "torso")).toBe(true);
    // Case-sensitive ids, parts of other rigs and rigless assets never match.
    expect(isRobotMaterialPart("humanoid", "Head")).toBe(false);
    expect(isRobotMaterialPart("humanoid", "body")).toBe(false);
    expect(isRobotMaterialPart("robotdog", "body")).toBe(true);
    expect(isRobotMaterialPart("camera", "head")).toBe(false);
  });
});

describe("part material documents", () => {
  it("round-trips per-part visuals on robot components", () => {
    const p = createProject("Part materials");
    const robot = makeComponent("humanoid", { x: 0, y: 0 });
    robot.partMaterials = {
      head: { body: { preset: "rubber" as const, finish: "matte" as const } },
      torso: { "slot:7": { color: "#101010" } },
    };
    p.items = [robot, makeComponent("camera", { x: 140, y: 0 })];
    const restored = parseProject(JSON.parse(JSON.stringify(p)));
    const saved = restored.items.find(
      (i): i is typeof robot => i.kind === "component" && i.id === robot.id,
    )!;
    expect(saved.partMaterials).toEqual(robot.partMaterials);
    // Legacy documents parse unchanged and empty maps normalize away.
    expect(parseProject(JSON.parse(JSON.stringify(p)))).toEqual(p);
    const emptied = parseProject({
      ...p,
      items: [{ ...robot, partMaterials: {} }],
    });
    expect(
      emptied.items[0].kind === "component" && emptied.items[0].partMaterials,
    ).toBeUndefined();
  });

  it("rejects overrides saved against other rigs, plain assets, notes and vehicles", () => {
    const p = createProject("Part validation");
    const robot = makeComponent("humanoid", { x: 0, y: 0 });
    const sensor = makeComponent("camera", { x: 140, y: 0 });
    p.items = [robot, sensor];
    expect(() =>
      parseProject({
        ...p,
        items: [
          {
            ...robot,
            partMaterials: { body: { body: { preset: "glass" as const } } },
          },
        ],
      }),
    ).toThrow();
    expect(() =>
      parseProject({
        ...p,
        items: [
          {
            ...sensor,
            partMaterials: { head: { body: { preset: "glass" as const } } },
          },
        ],
      }),
    ).toThrow();
    expect(() =>
      parseProject({
        ...p,
        items: [{ ...makeNote({ x: 0, y: 0 }), partMaterials: { head: {} } }],
      }),
    ).toThrow();
    expect(() =>
      parseProject({
        ...p,
        vehicle: { ...p.vehicle!, partMaterials: { head: {} } },
        items: [],
      }),
    ).toThrow();
  });
});

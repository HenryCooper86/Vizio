import { describe, expect, it } from "vitest";
import { applyCommand } from "./commands";
import { createProject, makeComponent, makeNote } from "../model/projects";
import { parseProject } from "../model/schema";
import type { ComponentItem, Project } from "../model/types";
import type { MaterialOverride } from "../model/materials";

const steel = { preset: "steel" as const, finish: "satin" as const };

/** Fresh platforms arrive locked; material edits follow the lock like every
 * other edit, so tests unlock through the same command users would. */
function unlockedVehicle(p: Project): Project {
  return p.vehicle
    ? applyCommand(p, {
        type: "patch",
        id: p.vehicle.id,
        patch: { locked: false },
      })
    : p;
}

function componentOf(p: Project, id: string): ComponentItem {
  const item = p.items.find((i) => i.id === id);
  if (item?.kind !== "component") throw Error("missing test component");
  return item;
}

describe("setMaterial", () => {
  it("applies one region to many assets in a single command", () => {
    const p = unlockedVehicle(createProject("Materials"));
    const camera = makeComponent("camera", { x: 0, y: 0 });
    const locked = { ...makeComponent("lidar", { x: 90, y: 0 }), locked: true };
    p.items = [camera, locked, makeNote({ x: 200, y: 0 })];
    const next = applyCommand(p, {
      type: "setMaterial",
      ids: [p.vehicle!.id, camera.id, locked.id, "ghost"],
      region: "body",
      patch: steel,
    });
    expect(next.vehicle?.materials).toEqual({ body: steel });
    const edited = componentOf(next, camera.id);
    expect(edited.materials).toEqual({ body: steel });
    // Locked targets are skipped; notes and unknown ids never match.
    expect(componentOf(next, locked.id).materials).toBeUndefined();
    expect(edited.color).toBe(camera.color);
    expect(next.vehicle?.color).toBe(p.vehicle?.color);
    expect(parseProject(JSON.parse(JSON.stringify(next)))).toEqual(next);
  });

  it("merges patches, clears fields and drops emptied regions", () => {
    const p = unlockedVehicle(createProject("Merge"));
    const id = p.vehicle!.id;
    const painted = applyCommand(p, {
      type: "setMaterial",
      ids: [id],
      region: "body",
      patch: { preset: "painted-metal", color: "#C8102E", finish: "matte" },
    });
    const tweaked = applyCommand(painted, {
      type: "setMaterial",
      ids: [id],
      region: "body",
      patch: { finish: "polished" },
    });
    expect(tweaked.vehicle?.materials).toEqual({
      body: { preset: "painted-metal", color: "#C8102E", finish: "polished" },
    });
    const cleared = applyCommand(tweaked, {
      type: "setMaterial",
      ids: [id],
      region: "body",
      patch: { preset: undefined, color: undefined, finish: undefined },
    });
    expect(cleared.vehicle && Object.hasOwn(cleared.vehicle, "materials")).toBe(
      false,
    );
    expect(cleared.vehicle?.color).toBe(tweaked.vehicle?.color);
  });

  it("removes one region with an undefined patch and keeps the rest", () => {
    const p = unlockedVehicle(createProject("Remove"));
    const id = p.vehicle!.id;
    const both = applyCommand(
      applyCommand(p, {
        type: "setMaterial",
        ids: [id],
        region: "body",
        patch: steel,
      }),
      { type: "setMaterial", ids: [id], region: "finish:metal", patch: steel },
    );
    const trimmed = applyCommand(both, {
      type: "setMaterial",
      ids: [id],
      region: "body",
      patch: undefined,
    });
    expect(trimmed.vehicle?.materials).toEqual({ "finish:metal": steel });
  });

  it("treats no-op and invalid edits as non-events", () => {
    const p = unlockedVehicle(createProject("No-ops"));
    const id = p.vehicle!.id;
    const saved = applyCommand(p, {
      type: "setMaterial",
      ids: [id],
      region: "slot:12",
      patch: steel,
    });
    // Same values again, empty patch, missing targets: identity is what keeps
    // history free of spurious entries.
    expect(
      applyCommand(saved, {
        type: "setMaterial",
        ids: [id],
        region: "slot:12",
        patch: steel,
      }),
    ).toBe(saved);
    expect(
      applyCommand(p, {
        type: "setMaterial",
        ids: [id],
        region: "body",
        patch: {},
      }),
    ).toBe(p);
    expect(
      applyCommand(saved, {
        type: "setMaterial",
        ids: ["ghost"],
        region: "body",
        patch: steel,
      }),
    ).toBe(saved);
    expect(
      applyCommand(saved, {
        type: "setMaterial",
        ids: [id],
        region: "wheels",
        patch: steel,
      }),
    ).toBe(saved);
    const wood = { preset: "wood" } as unknown as Partial<MaterialOverride>;
    expect(
      applyCommand(saved, {
        type: "setMaterial",
        ids: [id],
        region: "body",
        patch: wood,
      }),
    ).toBe(saved);
    expect(
      applyCommand(saved, {
        type: "setMaterial",
        ids: [id],
        region: "body",
        patch: { color: "#FFF" },
      }),
    ).toBe(saved);
    // The factory vehicle stays locked and therefore untouched.
    const factory = createProject("Locked");
    expect(
      applyCommand(factory, {
        type: "setMaterial",
        ids: [factory.vehicle!.id],
        region: "body",
        patch: steel,
      }),
    ).toBe(factory);
  });
});

describe("resetMaterials", () => {
  it("clears saved visuals only, across a bulk selection", () => {
    const p = unlockedVehicle(createProject("Reset"));
    const camera = makeComponent("camera", { x: 0, y: 0 });
    const locked = {
      ...makeComponent("lidar", { x: 90, y: 0 }),
      locked: true,
      materials: {
        body: { preset: "rubber" as const, finish: "matte" as const },
      },
    };
    p.items = [camera, locked];
    const saved = applyCommand(
      applyCommand(p, {
        type: "setMaterial",
        ids: [p.vehicle!.id, camera.id, locked.id],
        region: "body",
        patch: { preset: "rubber", finish: "matte" },
      }),
      {
        type: "setMaterial",
        ids: [p.vehicle!.id],
        region: "slot:4",
        patch: { color: "#101010" },
      },
    );
    const reset = applyCommand(saved, {
      type: "resetMaterials",
      ids: [p.vehicle!.id, camera.id, locked.id, "ghost"],
    });
    expect(reset.vehicle && Object.hasOwn(reset.vehicle, "materials")).toBe(
      false,
    );
    expect(componentOf(reset, camera.id).materials).toBeUndefined();
    // Locked targets keep their visuals; layout color always survives.
    expect(componentOf(reset, locked.id).materials).toEqual({
      body: { preset: "rubber", finish: "matte" },
    });
    expect(reset.vehicle?.color).toBe(saved.vehicle?.color);
    expect(componentOf(reset, camera.id).color).toBe(camera.color);
    expect(parseProject(JSON.parse(JSON.stringify(reset)))).toEqual(reset);
    // Resetting again is a no-op.
    expect(
      applyCommand(reset, {
        type: "resetMaterials",
        ids: [p.vehicle!.id, camera.id],
      }),
    ).toBe(reset);
  });

  it("is a no-op when nothing was saved", () => {
    const p = createProject("Nothing saved");
    expect(
      applyCommand(p, { type: "resetMaterials", ids: [p.vehicle!.id] }),
    ).toBe(p);
  });

  it("clears per-part overrides together with whole-asset visuals", () => {
    const p = createProject("Reset parts");
    const robot = makeComponent("humanoid", { x: 0, y: 0 });
    const locked = {
      ...makeComponent("humanoid", { x: 160, y: 0 }),
      locked: true,
      partMaterials: { head: { body: steel } },
    };
    p.items = [robot, locked];
    const saved = applyCommand(
      applyCommand(p, {
        type: "setPartMaterial",
        id: robot.id,
        partId: "head",
        region: "body",
        patch: steel,
      }),
      {
        type: "setPartMaterial",
        id: robot.id,
        partId: "pelvis",
        region: "body",
        patch: steel,
      },
    );
    // A root with only per-part overrides still resets, and repeating is a
    // non-event; locked roots keep theirs.
    const reset = applyCommand(saved, {
      type: "resetMaterials",
      ids: [robot.id, locked.id],
    });
    expect(Object.hasOwn(componentOf(reset, robot.id), "partMaterials")).toBe(
      false,
    );
    expect(componentOf(reset, robot.id).color).toBe(robot.color);
    expect(componentOf(reset, locked.id).partMaterials).toEqual({
      head: { body: steel },
    });
    expect(
      applyCommand(reset, { type: "resetMaterials", ids: [robot.id] }),
    ).toBe(reset);
    expect(parseProject(JSON.parse(JSON.stringify(reset)))).toEqual(reset);
  });
});

describe("materials survive other edits", () => {
  it("travel with duplication, patches and platform switches", () => {
    const p = unlockedVehicle(createProject("Survivors"));
    const camera = makeComponent("camera", { x: 0, y: 0 });
    p.items = [camera];
    const saved = applyCommand(
      applyCommand(p, {
        type: "setMaterial",
        ids: [p.vehicle!.id],
        region: "body",
        patch: { preset: "aluminium", finish: "polished" },
      }),
      {
        type: "setMaterial",
        ids: [camera.id],
        region: "finish:glass",
        patch: { preset: "glass" },
      },
    );
    const copied = applyCommand(saved, {
      type: "duplicateMany",
      ids: [camera.id],
    });
    const copy = copied.items.find(
      (i): i is ComponentItem => i.kind === "component" && i.id !== camera.id,
    )!;
    expect(copy.materials).toEqual({ "finish:glass": { preset: "glass" } });
    const relabeled = applyCommand(copied, {
      type: "patch",
      id: camera.id,
      patch: { label: "Front camera", color: "#246BCE" },
    });
    expect(componentOf(relabeled, camera.id).materials).toEqual({
      "finish:glass": { preset: "glass" },
    });
    // Semantic choices apply across platforms; source-specific slots must not.
    const switched = applyCommand(relabeled, {
      type: "setVehicle",
      asset: "truck",
      view: "side",
    });
    expect(switched.vehicle?.materials).toEqual({
      body: { preset: "aluminium", finish: "polished" },
    });
  });

  it("drops traversal slots when the platform source changes, not its view", () => {
    const project = unlockedVehicle(createProject("Platform materials"));
    project.vehicle!.materials = {
      body: { preset: "steel" },
      "slot:0": { preset: "glass" },
    };
    const side = applyCommand(project, {
      type: "setVehicle",
      asset: "car",
      view: "side",
    });
    expect(side.vehicle!.materials).toEqual(project.vehicle!.materials);
    const truck = applyCommand(side, {
      type: "setVehicle",
      asset: "truck",
      view: "side",
    });
    expect(truck.vehicle!.materials).toEqual({ body: { preset: "steel" } });
  });

  it("keeps edits saveable at the per-asset region limit", () => {
    const project = unlockedVehicle(createProject("Material limit"));
    project.vehicle!.materials = Object.fromEntries(
      Array.from({ length: 128 }, (_, index) => [
        `slot:${index}`,
        { preset: "steel" as const },
      ]),
    );
    const imported = parseProject(project);
    const id = imported.vehicle!.id;
    expect(
      applyCommand(imported, {
        type: "setMaterial",
        ids: [id],
        region: "body",
        patch: { preset: "plastic" },
      }),
    ).toBe(imported);
    const updated = applyCommand(imported, {
      type: "setMaterial",
      ids: [id],
      region: "slot:0",
      patch: { preset: "rubber" },
    });
    expect(updated.vehicle!.materials!["slot:0"]).toEqual({ preset: "rubber" });
    expect(parseProject(updated).vehicle!.materials).toEqual(
      updated.vehicle!.materials,
    );
    const cleared = applyCommand(updated, {
      type: "setMaterial",
      ids: [id],
      region: "slot:0",
      patch: undefined,
    });
    const added = applyCommand(cleared, {
      type: "setMaterial",
      ids: [id],
      region: "body",
      patch: { preset: "plastic" },
    });
    expect(added.vehicle!.materials!.body).toEqual({ preset: "plastic" });
    expect(parseProject(added).vehicle!.materials).toEqual(
      added.vehicle!.materials,
    );
  });
});

describe("setPartMaterial", () => {
  it("saves, merges and clears one part region without touching the asset", () => {
    const p = createProject("Part paint");
    const robot = makeComponent("humanoid", { x: 0, y: 0 });
    p.items = [robot];
    const saved = applyCommand(p, {
      type: "setPartMaterial",
      id: robot.id,
      partId: "head",
      region: "body",
      patch: { preset: "painted-metal", color: "#C8102E" },
    });
    expect(componentOf(saved, robot.id).partMaterials).toEqual({
      head: { body: { preset: "painted-metal", color: "#C8102E" } },
    });
    const tweaked = applyCommand(saved, {
      type: "setPartMaterial",
      id: robot.id,
      partId: "head",
      region: "body",
      patch: { finish: "matte" },
    });
    expect(componentOf(tweaked, robot.id).partMaterials).toEqual({
      head: {
        body: { preset: "painted-metal", color: "#C8102E", finish: "matte" },
      },
    });
    // Same values again keep history free of spurious entries.
    expect(
      applyCommand(tweaked, {
        type: "setPartMaterial",
        id: robot.id,
        partId: "head",
        region: "body",
        patch: { finish: "matte" },
      }),
    ).toBe(tweaked);
    const cleared = applyCommand(tweaked, {
      type: "setPartMaterial",
      id: robot.id,
      partId: "head",
      region: "body",
      patch: { color: undefined },
    });
    expect(componentOf(cleared, robot.id).partMaterials).toEqual({
      head: { body: { preset: "painted-metal", finish: "matte" } },
    });
    const removed = applyCommand(cleared, {
      type: "setPartMaterial",
      id: robot.id,
      partId: "head",
      region: "body",
      patch: undefined,
    });
    const gone = componentOf(removed, robot.id);
    expect(Object.hasOwn(gone, "partMaterials")).toBe(false);
    expect(gone.color).toBe(robot.color);
    expect(parseProject(JSON.parse(JSON.stringify(tweaked)))).toEqual(tweaked);
  });

  it("keeps whole-asset edits and resets away from part overrides", () => {
    const p = createProject("Part inheritance");
    const robot = makeComponent("humanoid", { x: 0, y: 0 });
    p.items = [robot];
    const saved = applyCommand(
      applyCommand(p, {
        type: "setPartMaterial",
        id: robot.id,
        partId: "head",
        region: "body",
        patch: steel,
      }),
      {
        type: "setMaterial",
        ids: [robot.id],
        region: "body",
        patch: { preset: "glass" },
      },
    );
    const edited = componentOf(saved, robot.id);
    expect(edited.materials).toEqual({ body: { preset: "glass" } });
    expect(edited.partMaterials).toEqual({ head: { body: steel } });
    const rootCleared = applyCommand(saved, {
      type: "setMaterial",
      ids: [robot.id],
      region: "body",
      patch: undefined,
    });
    const item = componentOf(rootCleared, robot.id);
    expect(item.materials).toBeUndefined();
    expect(item.partMaterials).toEqual({ head: { body: steel } });
  });

  it("treats invalid parts, regions, patches and locks as non-events", () => {
    const p = createProject("Part guards");
    const robot = makeComponent("humanoid", { x: 0, y: 0 });
    const locked = {
      ...makeComponent("humanoid", { x: 160, y: 0 }),
      locked: true,
    };
    const sensor = makeComponent("camera", { x: 320, y: 0 });
    p.items = [robot, locked, sensor, makeNote({ x: 480, y: 0 })];
    const saved = applyCommand(p, {
      type: "setPartMaterial",
      id: robot.id,
      partId: "head",
      region: "body",
      patch: steel,
    });
    const bad: {
      id: string;
      partId: string;
      region: string;
      patch: Partial<MaterialOverride> | undefined;
    }[] = [
      { id: robot.id, partId: "body", region: "body", patch: steel },
      { id: robot.id, partId: "Head", region: "body", patch: steel },
      { id: robot.id, partId: "pelvis", region: "wheels", patch: steel },
      { id: robot.id, partId: "pelvis", region: "slot:007", patch: steel },
      {
        id: robot.id,
        partId: "pelvis",
        region: "body",
        patch: { preset: "wood" } as unknown as Partial<MaterialOverride>,
      },
      {
        id: robot.id,
        partId: "pelvis",
        region: "body",
        patch: { color: "#FFF" },
      },
      { id: locked.id, partId: "head", region: "body", patch: steel },
      { id: sensor.id, partId: "head", region: "body", patch: steel },
      { id: "ghost", partId: "head", region: "body", patch: steel },
    ];
    for (const attempt of bad)
      expect(applyCommand(saved, { type: "setPartMaterial", ...attempt })).toBe(
        saved,
      );
    expect(componentOf(saved, robot.id).partMaterials).toEqual({
      head: { body: steel },
    });
  });

  it("keeps edits and removals available at the part-material limits", () => {
    const project = createProject("Part limits");
    const robot = makeComponent("humanoid", { x: 0, y: 0 });
    project.items = [robot];
    // 512 regions across four parts; every part sits at its own region cap.
    robot.partMaterials = Object.fromEntries(
      ["head", "torso", "pelvis", "left-upper-arm"].map((partId) => [
        partId,
        Object.fromEntries(
          Array.from({ length: 128 }, (_, n) => [
            `slot:${n}`,
            { preset: "steel" as const },
          ]),
        ),
      ]),
    );
    const imported = parseProject(project);
    const id = robot.id;
    // A new region on a full part, and a first region on a new part at the
    // document total, are refused...
    expect(
      applyCommand(imported, {
        type: "setPartMaterial",
        id,
        partId: "head",
        region: "slot:9000",
        patch: { preset: "rubber" },
      }),
    ).toBe(imported);
    expect(
      applyCommand(imported, {
        type: "setPartMaterial",
        id,
        partId: "right-upper-arm",
        region: "body",
        patch: steel,
      }),
    ).toBe(imported);
    // ...while edits and removals still land.
    const edited = applyCommand(imported, {
      type: "setPartMaterial",
      id,
      partId: "head",
      region: "slot:0",
      patch: { preset: "rubber" },
    });
    expect(componentOf(edited, id).partMaterials!.head!["slot:0"]).toEqual({
      preset: "rubber",
    });
    const freed = applyCommand(edited, {
      type: "setPartMaterial",
      id,
      partId: "head",
      region: "slot:1",
      patch: undefined,
    });
    const added = applyCommand(freed, {
      type: "setPartMaterial",
      id,
      partId: "right-upper-arm",
      region: "body",
      patch: steel,
    });
    expect(componentOf(added, id).partMaterials!["right-upper-arm"]).toEqual({
      body: steel,
    });
    expect(parseProject(JSON.parse(JSON.stringify(added)))).toEqual(added);
  });
});

describe("resetPartMaterials", () => {
  it("restores inheritance for one part only", () => {
    const p = createProject("Part reset");
    const robot = makeComponent("humanoid", { x: 0, y: 0 });
    p.items = [robot];
    const saved = applyCommand(
      applyCommand(
        applyCommand(p, {
          type: "setPartMaterial",
          id: robot.id,
          partId: "head",
          region: "body",
          patch: steel,
        }),
        {
          type: "setPartMaterial",
          id: robot.id,
          partId: "torso",
          region: "body",
          patch: { preset: "glass" },
        },
      ),
      {
        type: "setMaterial",
        ids: [robot.id],
        region: "body",
        patch: { preset: "plastic" },
      },
    );
    const reset = applyCommand(saved, {
      type: "resetPartMaterials",
      id: robot.id,
      partId: "head",
    });
    const item = componentOf(reset, robot.id);
    expect(item.partMaterials).toEqual({
      torso: { body: { preset: "glass" } },
    });
    expect(item.materials).toEqual({ body: { preset: "plastic" } });
    // Unknown parts, missing overrides and locks change nothing.
    expect(
      applyCommand(reset, {
        type: "resetPartMaterials",
        id: robot.id,
        partId: "head",
      }),
    ).toBe(reset);
    expect(
      applyCommand(reset, {
        type: "resetPartMaterials",
        id: robot.id,
        partId: "wheel",
      }),
    ).toBe(reset);
    const locked = applyCommand(reset, {
      type: "patch",
      id: robot.id,
      patch: { locked: true },
    });
    expect(
      applyCommand(locked, {
        type: "resetPartMaterials",
        id: robot.id,
        partId: "torso",
      }),
    ).toBe(locked);
    expect(parseProject(JSON.parse(JSON.stringify(reset)))).toEqual(reset);
  });

  it("drops the emptied outer map with the last part", () => {
    const p = createProject("Last part");
    const robot = makeComponent("humanoid", { x: 0, y: 0 });
    p.items = [robot];
    const saved = applyCommand(p, {
      type: "setPartMaterial",
      id: robot.id,
      partId: "pelvis",
      region: "finish:metal",
      patch: steel,
    });
    const reset = applyCommand(saved, {
      type: "resetPartMaterials",
      id: robot.id,
      partId: "pelvis",
    });
    expect(Object.hasOwn(componentOf(reset, robot.id), "partMaterials")).toBe(
      false,
    );
  });
});

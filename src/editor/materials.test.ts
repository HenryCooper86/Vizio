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
      applyCommand(p, { type: "setMaterial", ids: [id], region: "body", patch: {} }),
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
      materials: { body: { preset: "rubber" as const, finish: "matte" as const } },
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
    const side = applyCommand(project, { type: "setVehicle", asset: "car", view: "side" });
    expect(side.vehicle!.materials).toEqual(project.vehicle!.materials);
    const truck = applyCommand(side, { type: "setVehicle", asset: "truck", view: "side" });
    expect(truck.vehicle!.materials).toEqual({ body: { preset: "steel" } });
  });

  it("keeps edits saveable at the per-asset region limit", () => {
    const project = unlockedVehicle(createProject("Material limit"));
    project.vehicle!.materials = Object.fromEntries(
      Array.from({ length: 128 }, (_, index) => [`slot:${index}`, { preset: "steel" as const }]),
    );
    const imported = parseProject(project);
    const id = imported.vehicle!.id;
    expect(applyCommand(imported, {
      type: "setMaterial", ids: [id], region: "body", patch: { preset: "plastic" },
    })).toBe(imported);
    const updated = applyCommand(imported, {
      type: "setMaterial", ids: [id], region: "slot:0", patch: { preset: "rubber" },
    });
    expect(updated.vehicle!.materials!["slot:0"]).toEqual({ preset: "rubber" });
    expect(parseProject(updated).vehicle!.materials).toEqual(updated.vehicle!.materials);
    const cleared = applyCommand(updated, {
      type: "setMaterial", ids: [id], region: "slot:0", patch: undefined,
    });
    const added = applyCommand(cleared, {
      type: "setMaterial", ids: [id], region: "body", patch: { preset: "plastic" },
    });
    expect(added.vehicle!.materials!.body).toEqual({ preset: "plastic" });
    expect(parseProject(added).vehicle!.materials).toEqual(added.vehicle!.materials);
  });
});

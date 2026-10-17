import { describe, expect, it, vi } from "vitest";
import { applyCommand, type Command } from "../editor/commands";
import { createProject, makeComponent, makeNote } from "../model/projects";
import type { ComponentItem, Connection, Project } from "../model/types";
import { forgetModel, registerModel } from "../assets/modelStore";
import { recomputeBindings } from "../assets/interactions";
import type { Editor } from "../editor/useEditor";
import {
  captureSelection,
  defaultAssemblyName,
  insertAssemblyInto,
  missingModelIds,
  planInsertion,
  reservedIds,
} from "./recipe";

function baseProject(): Project {
  return createProject("Assembly source");
}

function withItems(project: Project, ...items: Project["items"]): Project {
  return { ...project, items: [...project.items, ...items] };
}

function componentOf(items: Project["items"], id: string): ComponentItem {
  const item = items.find((i) => i.id === id);
  if (!item || item.kind !== "component")
    throw Error(`expected component ${id}`);
  return item;
}

function edge(source: string, target: string): Connection {
  return {
    id: `edge-${source}-${target}`,
    source,
    target,
    kind: "data",
    label: "link",
    arrow: false,
    color: "#4B5563",
  };
}

function mounted(
  project: Project,
  id: string,
  hostId: string,
  mountId: string,
): Project {
  const next = applyCommand(project, { type: "mount", id, hostId, mountId });
  if (next === project)
    throw Error(`mount failed: ${id} on ${hostId}/${mountId}`);
  return next;
}

describe("captureSelection", () => {
  it("takes mounted descendants of a selected host, keeping internal bindings", () => {
    const humanoid = makeComponent("humanoid", { x: 100, y: 100 });
    let p = withItems(baseProject(), humanoid);
    const lidar = makeComponent("lidar", { x: 0, y: 0 });
    const arm = makeComponent("jointactuator", { x: 300, y: 300 });
    p = withItems(p, lidar, arm);
    p = mounted(p, lidar.id, humanoid.id, "head");
    p = mounted(p, arm.id, humanoid.id, "shoulder");
    const encoder = makeComponent("rotaryencoder", { x: 0, y: 0 });
    p = withItems(p, encoder);
    p = mounted(p, encoder.id, arm.id, "shaft");

    const result = captureSelection(p, [humanoid.id]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.draft.items.map((i) => i.id).sort()).toEqual(
      [humanoid.id, lidar.id, arm.id, encoder.id].sort(),
    );
    expect(componentOf(result.draft.items, lidar.id).mount).toEqual({
      hostId: humanoid.id,
      mountId: "head",
    });
    expect(componentOf(result.draft.items, encoder.id).mount).toEqual({
      hostId: arm.id,
      mountId: "shaft",
    });
  });

  it("detaches items mounted outside the selection at their resolved placement and never includes a vehicle", () => {
    let p = baseProject();
    const roofLidar = makeComponent("lidar", { x: 500, y: 100 });
    const dashCam = makeComponent("camera", { x: 500, y: 300 });
    p = withItems(p, roofLidar, dashCam);
    p = mounted(p, roofLidar.id, p.vehicle!.id, "roof");
    p = mounted(p, dashCam.id, p.vehicle!.id, "windshield");

    const result = captureSelection(p, [roofLidar.id, dashCam.id]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.draft.items.map((i) => i.id).sort()).toEqual(
      [roofLidar.id, dashCam.id].sort(),
    );
    // Detached in place: no binding, coordinates frozen at the resolved cache.
    const resolved = recomputeBindings(p);
    for (const item of result.draft.items) {
      const captured = componentOf(result.draft.items, item.id);
      expect(captured.mount).toBeUndefined();
      const bound = componentOf(resolved.items, item.id);
      expect(captured.x).toBe(bound.x);
      expect(captured.y).toBe(bound.y);
      expect(captured.rotation).toBe(bound.rotation);
    }
  });

  it("detaches a selected child from an unselected component host without pulling the host in", () => {
    const host = makeComponent("robotdog", { x: 50, y: 50 });
    let p = withItems(baseProject(), host);
    const sensor = makeComponent("lidar", { x: 0, y: 0 });
    p = withItems(p, sensor);
    p = mounted(p, sensor.id, host.id, "front");

    const result = captureSelection(p, [sensor.id]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.draft.items.map((i) => i.id)).toEqual([sensor.id]);
    expect(componentOf(result.draft.items, sensor.id).mount).toBeUndefined();
  });

  it("explains the selection requirements when nothing usable is selected", () => {
    const p = baseProject();
    const empty = captureSelection(p, []);
    expect(empty.ok).toBe(false);
    if (empty.ok) return;
    expect(empty.failure.reason).toBe("empty");
    expect(empty.failure.message).toMatch(
      /Select one or more components or notes/,
    );
    expect(empty.failure.message).toMatch(/Vehicle platforms/i);

    const vehicleOnly = captureSelection(p, [p.vehicle!.id]);
    expect(vehicleOnly.ok).toBe(false);
  });

  it("keeps only internal wiring and referenced flat groups", () => {
    const lidar = makeComponent("lidar", { x: 0, y: 0 });
    const ecu = makeComponent("ecu", { x: 200, y: 0 });
    const outside = makeComponent("motor", { x: 900, y: 900 });
    const note = makeNote({ x: 0, y: 400 });
    let p = withItems(baseProject(), lidar, ecu, outside, note);
    p = {
      ...p,
      groups: [
        { id: "g-pod", name: "Pod" },
        { id: "g-other", name: "Unrelated" },
      ],
      items: p.items.map((i) =>
        i.id === lidar.id || i.id === ecu.id ? { ...i, groupId: "g-pod" } : i,
      ),
      connections: [edge(lidar.id, ecu.id), edge(lidar.id, outside.id)],
    };

    const result = captureSelection(p, [lidar.id, ecu.id, note.id]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.draft.connections).toEqual([edge(lidar.id, ecu.id)]);
    expect(result.draft.groups).toEqual([{ id: "g-pod", name: "Pod" }]);
    expect(result.draft.items.find((i) => i.id === lidar.id)!.groupId).toBe(
      "g-pod",
    );
    expect(result.draft.items.find((i) => i.id === note.id)!.kind).toBe("note");
    expect(defaultAssemblyName(result.draft)).toBe("2-part assembly");
  });

  it("preserves articulation, hardware and physical profiles, and lock state", () => {
    const robot = {
      ...makeComponent("humanoid", { x: 10, y: 10 }),
      locked: true,
      hardware: { powerW: 45, source: "vendor sheet" },
      physical: { body: "dynamic" as const, massKg: 12.5 },
      articulation: {
        version: 1 as const,
        values: { shoulder: 20 } as Record<string, number>,
      },
    };
    const p = withItems(baseProject(), robot);
    const result = captureSelection(p, [robot.id]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const captured = componentOf(result.draft.items, robot.id);
    expect(captured.locked).toBe(true);
    expect(captured.hardware).toEqual({ powerW: 45, source: "vendor sheet" });
    expect(captured.physical).toEqual({ body: "dynamic", massKg: 12.5 });
    expect(captured.articulation).toEqual(robot.articulation);
  });

  it("tracks uploaded models the selection references", () => {
    const meta = {
      id: "pod-1",
      name: "Pod",
      kind: "component" as const,
      createdAt: "2026-10-01T00:00:00.000Z",
      sizeBytes: 4096,
    };
    const custom = makeComponent("custom", { x: 0, y: 0 }, "pod-1");
    const p = withItems(baseProject(), custom);
    const result = captureSelection(p, [custom.id]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.draft.modelIds).toEqual(["pod-1"]);
    registerModel(meta);
    expect(missingModelIds({ items: result.draft.items })).toEqual([]);
    forgetModel("pod-1");
    expect(missingModelIds({ items: result.draft.items })).toEqual(["pod-1"]);
  });

  it("is safe for IDs that collide with Object prototype members", () => {
    const tricky = makeComponent("lidar", { x: 0, y: 0 });
    const host = makeComponent("humanoid", { x: 0, y: 0 });
    let p = withItems(baseProject(), tricky, host);
    p = {
      ...p,
      items: p.items.map((i) =>
        i === tricky ? { ...i, id: "toString" } : { ...i, id: "__proto__" },
      ),
    };
    p = mounted(p, "toString", "__proto__", "head");
    const result = captureSelection(p, ["__proto__"]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.draft.items.map((i) => i.id).sort()).toEqual([
      "__proto__",
      "toString",
    ]);
    const plan = planInsertion({ ...result.draft }, baseProject());
    expect(plan.items.map((i) => i.id)).not.toContain("toString");
  });
});

describe("planInsertion", () => {
  function podRecipe() {
    const host = makeComponent("humanoid", { x: 100, y: 100 });
    let p = withItems(baseProject(), host);
    const lidar = makeComponent("lidar", { x: 0, y: 0 });
    p = withItems(p, lidar);
    p = mounted(p, lidar.id, host.id, "head");
    const capture = captureSelection(p, [host.id]);
    if (!capture.ok) throw Error("capture failed");
    return capture.draft;
  }

  it("remaps every identity and translates 2D and 3D placement as one piece", () => {
    const draft = podRecipe();
    const recipe = {
      ...draft,
      items: draft.items.map((i) =>
        i.id === draft.items[0].id
          ? {
              ...i,
              pose3d: { x: 1, y: 0, z: 2, rx: 0, ry: 0, rz: 0, scale: 1 },
            }
          : i,
      ),
    };
    const snapshot = structuredClone(recipe);
    const target = createProject("Destination");

    const plan = planInsertion(recipe, target);
    const originalIds = new Set(recipe.items.map((i) => i.id));
    const planIds = new Set(plan.items.map((i) => i.id));
    expect(planIds.size).toBe(recipe.items.length);
    for (const id of originalIds) expect(planIds.has(id)).toBe(false);
    for (const id of reservedIds(target)) expect(planIds.has(id)).toBe(false);

    // Internal references follow the fresh identities.
    const hostCopy = plan.items[0];
    const childCopy = plan.items.find(
      (i): i is ComponentItem => i.kind === "component" && !!i.mount,
    );
    if (!childCopy) throw Error("expected a mounted child in the plan");
    expect(childCopy.mount!.hostId).toBe(hostCopy.id);
    expect(childCopy.mount!.mountId).toBe("head");
    for (const connection of plan.connections) {
      expect(planIds.has(connection.source)).toBe(true);
      expect(planIds.has(connection.target)).toBe(true);
      expect(recipe.connections.map((e) => e.id)).not.toContain(connection.id);
    }

    // The whole recipe shifts by one shared delta; 3D follows at 100 px/m.
    const dx = plan.items[0].x - recipe.items[0].x;
    const dy = plan.items[0].y - recipe.items[0].y;
    expect(dx).toBeGreaterThan(0);
    plan.items.forEach((item, index) => {
      expect(item.x - recipe.items[index].x).toBe(dx);
      expect(item.y - recipe.items[index].y).toBe(dy);
    });
    const hostPose = plan.items[0].pose3d;
    if (!hostPose) throw Error("expected translated pose");
    expect(hostPose.x).toBeCloseTo(recipe.items[0].pose3d!.x + dx / 100);
    expect(hostPose.z).toBeCloseTo(recipe.items[0].pose3d!.z + dy / 100);

    // The source recipe is never mutated.
    expect(recipe).toEqual(snapshot);
  });

  it("produces independent copies that cascade to the right of existing content", () => {
    const draft = podRecipe();
    const target = createProject("Destination");
    const first = planInsertion(draft, target);
    // The real command merges the copy atomically, so a second plan sees it.
    const afterFirst = applyCommand(target, {
      type: "insertAssembly",
      items: first.items,
      connections: first.connections,
      groups: first.groups,
    });
    expect(afterFirst.items.length).toBe(
      target.items.length + draft.items.length,
    );

    const second = planInsertion(draft, afterFirst);
    const firstIds = new Set(first.items.map((i) => i.id));
    expect(second.items.some((i) => firstIds.has(i.id))).toBe(false);
    const dx1 = first.items[0].x - draft.items[0].x;
    const dx2 = second.items[0].x - draft.items[0].x;
    expect(dx2).toBeGreaterThan(dx1);
  });
});

describe("insertAssemblyInto", () => {
  function editorFor(project: Project, isGesturing = false) {
    const dispatch = vi.fn(
      (command: Command) => applyCommand(project, command) as Project,
    );
    const setSelection = vi.fn();
    const editor = {
      project,
      selectedIds: [],
      isGesturing,
      dispatch,
      setSelection,
    } as unknown as Editor;
    return { editor, dispatch, setSelection };
  }

  function simpleRecipe() {
    const lidar = makeComponent("lidar", { x: 0, y: 0 });
    const p = withItems(baseProject(), lidar);
    const capture = captureSelection(p, [lidar.id]);
    if (!capture.ok) throw Error("capture failed");
    return {
      id: "r1",
      name: "Pod",
      createdAt: "2026-10-01T00:00:00.000Z",
      updatedAt: "2026-10-01T00:00:00.000Z",
      ...capture.draft,
    };
  }

  it("inserts one atomic command and selects the fresh copy", () => {
    const { editor, dispatch, setSelection } = editorFor(
      createProject("Target"),
    );
    const recipe = simpleRecipe();
    const outcome = insertAssemblyInto(editor, recipe);
    expect(outcome.ok).toBe(true);
    expect(dispatch).toHaveBeenCalledTimes(1);
    const command = dispatch.mock.calls[0][0];
    if (command.type !== "insertAssembly")
      throw Error("expected insertAssembly");
    expect(command.items).toHaveLength(1);
    expect(command.items[0].id).not.toBe(recipe.items[0].id);
    expect(setSelection).toHaveBeenCalledWith(command.items[0].id);
  });

  it("refuses while a gesture owns the editor", () => {
    const { editor, dispatch } = editorFor(createProject("Target"), true);
    const outcome = insertAssemblyInto(editor, simpleRecipe());
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.error).toMatch(/in progress/i);
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("reports failure and selects nothing when the command adds nothing", () => {
    const project = createProject("Target");
    const dispatch = vi.fn(() => project);
    const setSelection = vi.fn();
    const editor = {
      project,
      selectedIds: [],
      isGesturing: false,
      dispatch,
      setSelection,
    } as unknown as Editor;
    const outcome = insertAssemblyInto(editor, simpleRecipe());
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.error).toMatch(/limit/i);
    expect(setSelection).not.toHaveBeenCalled();
  });

  it("refuses to insert when a referenced uploaded model is gone", () => {
    forgetModel("pod-9");
    const custom = makeComponent("custom", { x: 0, y: 0 }, "pod-9");
    const p = withItems(baseProject(), custom);
    const capture = captureSelection(p, [custom.id]);
    if (!capture.ok) throw Error("capture failed");
    const recipe = {
      id: "r2",
      name: "Custom pod",
      createdAt: "2026-10-01T00:00:00.000Z",
      updatedAt: "2026-10-01T00:00:00.000Z",
      ...capture.draft,
    };
    const { editor, dispatch } = editorFor(createProject("Target"));
    const outcome = insertAssemblyInto(editor, recipe);
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.error).toMatch(/no longer on this device/);
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("reserves motion and presentation IDs against collisions", () => {
    const p = baseProject();
    p.motion = {
      scenarios: [
        {
          id: "s1",
          name: "Drive",
          duration: 2,
          keyframes: [{ id: "k1", time: 0, poses: {}, joints: {} }],
        },
      ],
    };
    p.presentation = { scenes: [] };
    const taken = reservedIds(p);
    expect(taken.has("s1")).toBe(true);
    expect(taken.has("k1")).toBe(true);
    expect(taken.has(p.vehicle!.id)).toBe(true);
  });
});

it("constrains one insertion delta to every spatial root instead of distorting an assembly at a boundary", () => {
  const destination = baseProject();
  destination.vehicle = null;
  const a = makeComponent("camera", { x: 0, y: 0 }),
    b = makeComponent("camera", { x: 200, y: 0 });
  a.pose3d = { x: 9999.5, y: 1, z: 0, rx: 0, ry: 0, rz: 0, scale: 1 };
  b.pose3d = { ...a.pose3d, x: 9998.5 };
  const plan = planInsertion(
    { items: [a, b], connections: [], groups: [] },
    destination,
  );
  expect(plan.items.map((item) => item.pose3d!.x)).toEqual([10000, 9999]);
  expect(plan.items.map((item, index) => item.x - [a, b][index].x)).toEqual([
    50, 50,
  ]);
  expect(a.pose3d.x).toBe(9999.5);
});

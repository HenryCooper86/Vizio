import { expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useEditor, type RemovalFeedback } from "./useEditor";
import { createProject, makeComponent } from "../model/projects";
import type { Connection, Project } from "../model/types";

function concept() {
  const p = createProject("Lifecycle");
  const sensor = makeComponent("camera", { x: 0, y: 0 }),
    compute = makeComponent("ecu", { x: 220, y: 0 }),
    locked = makeComponent("lidar", { x: 440, y: 0 });
  locked.locked = true;
  p.items = [sensor, compute, locked];
  return { p, sensor, compute, locked };
}

function edge(id: string, source: string, target: string): Connection {
  return {
    id,
    source,
    target,
    kind: "data",
    label: "",
    arrow: true,
    color: "#8499AB",
  };
}

it("removes a selection immediately and leaves no dangling ids", () => {
  const { p, sensor } = concept();
  const { result } = renderHook(() => useEditor(p));
  const outcome: { feedback: RemovalFeedback | null } = { feedback: null };
  act(() => result.current.setSelection(sensor.id));
  act(() => {
    outcome.feedback = result.current.removeSelection();
  });
  expect(outcome.feedback?.removed).toBe(1);
  expect(result.current.project.items.some((i) => i.id === sensor.id)).toBe(
    false,
  );
  expect(result.current.selectedIds).toEqual([]);
  expect(result.current.selection).toBeNull();
});

it("keeps locked objects with a count, preserves their wires and needs one undo", () => {
  const { p, sensor, compute, locked } = concept();
  p.connections = [
    edge("wire-shared", compute.id, locked.id),
    edge("wire-doomed", sensor.id, compute.id),
  ];
  const { result } = renderHook(() => useEditor(p));
  const outcome: { feedback: RemovalFeedback | null } = { feedback: null };
  act(() => result.current.setSelection(sensor.id, true));
  act(() => result.current.setSelection(locked.id, true));
  act(() => {
    outcome.feedback = result.current.removeSelection();
  });
  expect(outcome.feedback?.removed).toBe(1);
  expect(outcome.feedback?.keptLocked).toBe(1);
  expect(outcome.feedback?.message).toContain("1 locked object was kept");
  const after = result.current.project;
  // The locked object stays, with the wire it keeps alive.
  expect(after.items.some((i) => i.id === locked.id)).toBe(true);
  expect(after.connections.some((e) => e.id === "wire-shared")).toBe(true);
  expect(after.items.some((i) => i.id === sensor.id)).toBe(false);
  expect(after.connections.some((e) => e.id === "wire-doomed")).toBe(false);
  // Only the deletable part of the selection clears.
  expect(result.current.selectedIds).toEqual([locked.id]);
  act(() => result.current.undo());
  const restored = result.current.project;
  expect(restored.items.some((i) => i.id === sensor.id)).toBe(true);
  expect(restored.connections.some((e) => e.id === "wire-doomed")).toBe(true);
  // deleteMany is a single history entry: one undo restored everything.
  expect(result.current.canUndo).toBe(false);
});

it("explains instead of removing when every selected object is locked", () => {
  const { p, locked } = concept();
  const { result } = renderHook(() => useEditor(p));
  const outcome: { feedback: RemovalFeedback | null } = { feedback: null };
  act(() => result.current.setSelection(locked.id));
  act(() => {
    outcome.feedback = result.current.removeSelection();
  });
  expect(outcome.feedback?.removed).toBe(0);
  expect(outcome.feedback?.keptLocked).toBe(1);
  expect(result.current.project).toBe(p);
  expect(result.current.canUndo).toBe(false);
  expect(result.current.selectedIds).toEqual([locked.id]);
  expect(result.current.removalFeedback?.message).toContain(
    "1 locked object was kept",
  );
});

it("never deletes a posed robot through its body part and offers the parent", () => {
  const p = createProject();
  const robot = makeComponent("humanoid", { x: 0, y: 0 });
  p.items = [robot];
  const { result } = renderHook(() => useEditor(p));
  const outcome: { feedback: RemovalFeedback | null } = { feedback: null };
  act(() => result.current.selectRobotPart(robot.id, "head"));
  act(() => {
    outcome.feedback = result.current.removeSelection();
  });
  expect(outcome.feedback?.partBlocked?.itemId).toBe(robot.id);
  expect(result.current.project).toBe(p);
  expect(result.current.removalFeedback?.message).toContain(
    "select the whole robot",
  );
  act(() => result.current.setSelection(outcome.feedback!.partBlocked!.itemId));
  expect(result.current.partSelection).toBeNull();
  expect(result.current.selectedIds).toEqual([robot.id]);
  act(() => {
    outcome.feedback = result.current.removeSelection();
  });
  expect(outcome.feedback?.removed).toBe(1);
  expect(result.current.project.items.some((i) => i.id === robot.id)).toBe(
    false,
  );
});

it("reconciles selection after every committed transition without restoring it", () => {
  const { p, sensor, compute } = concept();
  p.connections = [edge("wire-doomed", sensor.id, compute.id)];
  const { result } = renderHook(() => useEditor(p));
  act(() => result.current.setSelection(sensor.id, true));
  act(() => result.current.setSelection(compute.id, true));
  act(() => result.current.dispatch({ type: "delete", id: sensor.id }));
  expect(result.current.selectedIds).toEqual([compute.id]);
  expect(result.current.selection).toBe(compute.id);
  act(() => result.current.undo());
  // The deleted item returns, but nothing reselects it by guesswork.
  expect(result.current.project.items.some((i) => i.id === sensor.id)).toBe(
    true,
  );
  expect(result.current.selectedIds).toEqual([compute.id]);
  act(() => result.current.redo());
  expect(result.current.selectedIds).toEqual([compute.id]);
});

it("drops a selected connection together with its deleted endpoint", () => {
  const { p, sensor, compute } = concept();
  p.connections = [edge("wire", sensor.id, compute.id)];
  const { result } = renderHook(() => useEditor(p));
  act(() => result.current.setSelection("wire"));
  expect(result.current.selection).toBe("wire");
  act(() => result.current.dispatch({ type: "delete", id: sensor.id }));
  expect(result.current.selection).toBeNull();
  expect(result.current.selectedIds).toEqual([]);
});

it("keeps a still-valid selection across undo", () => {
  const { p, sensor } = concept();
  const { result } = renderHook(() => useEditor(p));
  act(() => result.current.setSelection(sensor.id));
  act(() =>
    result.current.dispatch({
      type: "moveMany",
      ids: [sensor.id],
      dx: 10,
      dy: 0,
    }),
  );
  act(() => result.current.undo());
  expect(result.current.selectedIds).toEqual([sensor.id]);
});

it("rolls a cancelled gesture back with no undo entry", () => {
  const { p, sensor } = concept();
  const { result } = renderHook(() => useEditor(p));
  act(() => result.current.setSelection(sensor.id));
  act(() => result.current.beginGesture());
  act(() =>
    result.current.previewGesture({
      type: "moveMany",
      ids: [sensor.id],
      dx: 40,
      dy: 0,
    }),
  );
  expect(result.current.isGesturing).toBe(true);
  expect(result.current.removeSelection()).toBeNull();
  act(() => result.current.cancelGesture());
  expect(result.current.project).toBe(p);
  expect(result.current.selectedIds).toEqual([sensor.id]);
  expect(result.current.canUndo).toBe(false);
});

it("replaces the document as a new generation and drops transient editors", () => {
  const { p, sensor } = concept();
  const { result } = renderHook(() => useEditor(p));
  act(() => result.current.setSelection(sensor.id));
  act(() =>
    result.current.setMountPrompt({
      itemId: sensor.id,
      hostId: p.vehicle!.id,
    }),
  );
  const generation = result.current.generation;
  const next = createProject("Replacement");
  let replaced = false;
  act(() => {
    replaced = result.current.replaceProject(
      next,
      result.current.committedProject,
    );
  });
  expect(replaced).toBe(true);
  expect(result.current.generation).toBe(generation + 1);
  expect(result.current.mountPrompt).toBeNull();
  expect(result.current.selection).toBeNull();
  expect(result.current.committedProject).toBe(next);
});

it("invalidates pending mount prompts when a revision is restored", () => {
  const { p, sensor } = concept();
  const { result } = renderHook(() => useEditor(p));
  act(() =>
    result.current.setMountPrompt({
      itemId: sensor.id,
      hostId: p.vehicle!.id,
    }),
  );
  const snapshot = JSON.parse(JSON.stringify(p)) as Project;
  snapshot.name = "Earlier";
  let restored = false;
  act(() => {
    restored = result.current.restoreRevision(
      snapshot,
      result.current.committedProject,
    );
  });
  expect(restored).toBe(true);
  expect(result.current.mountPrompt).toBeNull();
  expect(result.current.project.name).toBe("Earlier");
});

it("selects whole grouped robots without retaining a part or recording a design edit", () => {
  const p = createProject("Whole assets");
  const robot = makeComponent("humanoid", { x: 0, y: 0 });
  const camera = makeComponent("camera", { x: 220, y: 0 });
  p.groups = [{ id: "assembly", name: "Robot and camera" }];
  p.items = [
    { ...robot, groupId: "assembly" },
    { ...camera, groupId: "assembly" },
  ];
  p.connections = [edge("wire", robot.id, camera.id)];
  const { result } = renderHook(() => useEditor(p));
  act(() => result.current.selectRobotPart(robot.id, "head"));
  act(() => result.current.selectItems([robot.id, "wire", "missing", robot.id]));
  expect(result.current.selectedIds).toEqual([robot.id, camera.id]);
  expect(result.current.partSelection).toBeNull();
  expect(result.current.activeRobotControlId).toBeNull();
  expect(result.current.committedProject).toBe(p);
  expect(result.current.canUndo).toBe(false);
});

it("unions rectangle hits without toggling them and refuses changes while a gesture owns the editor", () => {
  const { p, sensor, compute, locked } = concept();
  const { result } = renderHook(() => useEditor(p));
  act(() => result.current.selectItems([sensor.id]));
  act(() => result.current.selectItems([sensor.id, compute.id], true));
  expect(result.current.selectedIds).toEqual([sensor.id, compute.id]);
  act(() => result.current.selectItems([], true));
  expect(result.current.selectedIds).toEqual([sensor.id, compute.id]);
  act(() => result.current.beginGesture());
  act(() => result.current.selectItems([locked.id]));
  expect(result.current.selectedIds).toEqual([sensor.id, compute.id]);
  act(() => result.current.cancelGesture());
  act(() => result.current.selectItems([locked.id]));
  expect(result.current.selectedIds).toEqual([locked.id]);
  act(() => result.current.selectItems([]));
  expect(result.current.selection).toBeNull();
  expect(result.current.selectedIds).toEqual([]);
  expect(result.current.project).toBe(p);
  expect(result.current.canUndo).toBe(false);
});

it("deletes whole rectangle-selected assets in one undo while retaining locked assets", () => {
  const { p, sensor, compute, locked } = concept();
  p.connections = [edge("wire", sensor.id, compute.id)];
  const { result } = renderHook(() => useEditor(p));
  act(() => result.current.selectItems([sensor.id, compute.id, locked.id]));
  act(() => result.current.removeSelection());
  expect(result.current.project.items.map((item) => item.id)).toEqual([locked.id]);
  expect(result.current.project.connections).toEqual([]);
  expect(result.current.selectedIds).toEqual([locked.id]);
  act(() => result.current.undo());
  expect(result.current.project.items).toEqual(p.items);
  expect(result.current.project.connections).toEqual(p.connections);
  expect(result.current.canUndo).toBe(false);
});

it("atomically rejects a second gesture without replacing the first preview", () => {
  const { p, sensor } = concept();
  const { result } = renderHook(() => useEditor(p));
  act(() => {
    expect(result.current.beginGesture()).toBe(true);
    result.current.previewGesture({
      type: "moveMany",
      ids: [sensor.id],
      dx: 40,
      dy: 0,
    });
    // The rendered isGesturing snapshot has not updated inside this event.
    expect(result.current.beginGesture()).toBe(false);
  });
  expect(result.current.project.items.find((item) => item.id === sensor.id)?.x).toBe(40);
  act(() => result.current.commitGesture());
  expect(result.current.committedProject.items.find((item) => item.id === sensor.id)?.x).toBe(40);
  act(() => result.current.undo());
  expect(result.current.project.items).toEqual(p.items);
  expect(result.current.canUndo).toBe(false);
});

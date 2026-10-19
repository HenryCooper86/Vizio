import { describe, expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useEditor } from "./useEditor";
import { createProject, makeComponent } from "../model/projects";
import type { ComponentItem, Project } from "../model/types";

const steel = { preset: "steel" as const, finish: "satin" as const };
const glass = { preset: "glass" as const };
const plastic = { preset: "plastic" as const };

/** A single unlocked humanoid robot; the factory vehicle stays out of the way
 * and the robot arrives unlocked so material edits land like real use. */
function robotDoc() {
  const p = createProject("Part material history");
  const robot = makeComponent("humanoid", { x: 0, y: 0 });
  p.items = [robot];
  return { p, robot };
}

function item(project: Project, id: string): ComponentItem {
  const found = project.items.find((i) => i.id === id);
  if (found?.kind !== "component") throw Error("missing test component");
  return found;
}

describe("part material history", () => {
  it("undoes and redoes a part material edit as one history entry", () => {
    const { p, robot } = robotDoc();
    const { result } = renderHook(() => useEditor(p));
    act(() =>
      result.current.dispatch({
        type: "setPartMaterial",
        id: robot.id,
        partId: "head",
        region: "body",
        patch: steel,
      }),
    );
    expect(
      item(result.current.committedProject, robot.id).partMaterials,
    ).toEqual({
      head: { body: steel },
    });
    expect(result.current.canUndo).toBe(true);
    expect(result.current.canRedo).toBe(false);

    act(() => result.current.undo());
    expect(result.current.committedProject).toBe(p);
    expect(
      item(result.current.committedProject, robot.id).partMaterials,
    ).toBeUndefined();
    expect(result.current.canUndo).toBe(false);
    expect(result.current.canRedo).toBe(true);

    act(() => result.current.redo());
    expect(
      item(result.current.committedProject, robot.id).partMaterials,
    ).toEqual({
      head: { body: steel },
    });
    expect(result.current.canUndo).toBe(true);
    expect(result.current.canRedo).toBe(false);
  });

  it("resets the whole asset clears root and part maps in one entry and undo restores both", () => {
    const { p, robot } = robotDoc();
    const { result } = renderHook(() => useEditor(p));
    act(() => {
      result.current.dispatch({
        type: "setMaterial",
        ids: [robot.id],
        region: "body",
        patch: plastic,
      });
      result.current.dispatch({
        type: "setPartMaterial",
        id: robot.id,
        partId: "head",
        region: "body",
        patch: steel,
      });
      result.current.dispatch({
        type: "setPartMaterial",
        id: robot.id,
        partId: "torso",
        region: "body",
        patch: glass,
      });
    });
    expect(item(result.current.committedProject, robot.id).materials).toEqual({
      body: plastic,
    });
    expect(
      item(result.current.committedProject, robot.id).partMaterials,
    ).toEqual({
      head: { body: steel },
      torso: { body: glass },
    });

    act(() =>
      result.current.dispatch({ type: "resetMaterials", ids: [robot.id] }),
    );
    expect(
      item(result.current.committedProject, robot.id).materials,
    ).toBeUndefined();
    expect(
      item(result.current.committedProject, robot.id).partMaterials,
    ).toBeUndefined();

    act(() => result.current.undo());
    expect(item(result.current.committedProject, robot.id).materials).toEqual({
      body: plastic,
    });
    expect(
      item(result.current.committedProject, robot.id).partMaterials,
    ).toEqual({
      head: { body: steel },
      torso: { body: glass },
    });
  });

  it("resets one part only, keeping root visuals and sibling parts", () => {
    const { p, robot } = robotDoc();
    const { result } = renderHook(() => useEditor(p));
    act(() => {
      result.current.dispatch({
        type: "setMaterial",
        ids: [robot.id],
        region: "body",
        patch: plastic,
      });
      result.current.dispatch({
        type: "setPartMaterial",
        id: robot.id,
        partId: "head",
        region: "body",
        patch: steel,
      });
      result.current.dispatch({
        type: "setPartMaterial",
        id: robot.id,
        partId: "torso",
        region: "body",
        patch: glass,
      });
    });
    act(() =>
      result.current.dispatch({
        type: "resetPartMaterials",
        id: robot.id,
        partId: "head",
      }),
    );
    const after = item(result.current.committedProject, robot.id);
    expect(after.partMaterials).toEqual({ torso: { body: glass } });
    expect(after.materials).toEqual({ body: plastic });

    act(() => result.current.undo());
    expect(
      item(result.current.committedProject, robot.id).partMaterials,
    ).toEqual({
      head: { body: steel },
      torso: { body: glass },
    });
  });

  it("keeps part overrides when a root region is reset", () => {
    const { p, robot } = robotDoc();
    const { result } = renderHook(() => useEditor(p));
    act(() => {
      result.current.dispatch({
        type: "setMaterial",
        ids: [robot.id],
        region: "body",
        patch: glass,
      });
      result.current.dispatch({
        type: "setPartMaterial",
        id: robot.id,
        partId: "head",
        region: "body",
        patch: steel,
      });
    });
    act(() =>
      result.current.dispatch({
        type: "setMaterial",
        ids: [robot.id],
        region: "body",
        patch: undefined,
      }),
    );
    const after = item(result.current.committedProject, robot.id);
    expect(after.materials).toBeUndefined();
    expect(after.partMaterials).toEqual({ head: { body: steel } });
  });

  it("keeps history clean for locked, invalid and repeated part material edits", () => {
    const { p, robot } = robotDoc();
    const locked = {
      ...makeComponent("humanoid", { x: 200, y: 0 }),
      locked: true,
    };
    p.items = [robot, locked];
    const { result } = renderHook(() => useEditor(p));

    act(() =>
      result.current.dispatch({
        type: "setPartMaterial",
        id: locked.id,
        partId: "head",
        region: "body",
        patch: steel,
      }),
    );
    expect(result.current.committedProject).toBe(p);
    expect(result.current.canUndo).toBe(false);

    act(() =>
      result.current.dispatch({
        type: "setPartMaterial",
        id: robot.id,
        partId: "wheel",
        region: "body",
        patch: steel,
      }),
    );
    expect(result.current.committedProject).toBe(p);
    expect(result.current.canUndo).toBe(false);

    act(() =>
      result.current.dispatch({
        type: "resetPartMaterials",
        id: robot.id,
        partId: "head",
      }),
    );
    expect(result.current.committedProject).toBe(p);
    expect(result.current.canUndo).toBe(false);

    act(() =>
      result.current.dispatch({
        type: "setPartMaterial",
        id: robot.id,
        partId: "head",
        region: "body",
        patch: steel,
      }),
    );
    expect(result.current.canUndo).toBe(true);
    const saved = result.current.committedProject;
    act(() =>
      result.current.dispatch({
        type: "setPartMaterial",
        id: robot.id,
        partId: "head",
        region: "body",
        patch: steel,
      }),
    );
    // Identical repeat is a non-event: same document, still exactly one entry.
    expect(result.current.committedProject).toBe(saved);
    expect(result.current.canUndo).toBe(true);
    act(() => result.current.undo());
    expect(result.current.committedProject).toBe(p);
    expect(result.current.canUndo).toBe(false);
  });

  it("commits a part material gesture as one entry and never leaks the preview into history", () => {
    const { p, robot } = robotDoc();
    const { result } = renderHook(() => useEditor(p));
    act(() => {
      expect(result.current.beginGesture()).toBe(true);
      result.current.previewGesture({
        type: "setPartMaterial",
        id: robot.id,
        partId: "head",
        region: "body",
        patch: steel,
      });
    });
    expect(result.current.isGesturing).toBe(true);
    expect(item(result.current.project, robot.id).partMaterials).toEqual({
      head: { body: steel },
    });
    // The live preview never became committed history.
    expect(result.current.committedProject).toBe(p);
    expect(result.current.canUndo).toBe(false);

    act(() => result.current.commitGesture());
    expect(result.current.isGesturing).toBe(false);
    expect(
      item(result.current.committedProject, robot.id).partMaterials,
    ).toEqual({
      head: { body: steel },
    });
    expect(result.current.canUndo).toBe(true);

    act(() => result.current.undo());
    expect(result.current.committedProject).toBe(p);
    expect(result.current.canUndo).toBe(false);
  });

  it("cancels a part material gesture without recording history", () => {
    const { p, robot } = robotDoc();
    const { result } = renderHook(() => useEditor(p));
    act(() => {
      result.current.beginGesture();
      result.current.previewGesture({
        type: "setPartMaterial",
        id: robot.id,
        partId: "head",
        region: "body",
        patch: steel,
      });
    });
    expect(result.current.isGesturing).toBe(true);
    act(() => result.current.cancelGesture());
    expect(result.current.isGesturing).toBe(false);
    expect(result.current.committedProject).toBe(p);
    expect(result.current.canUndo).toBe(false);
    expect(
      item(result.current.project, robot.id).partMaterials,
    ).toBeUndefined();
  });
});

import { expect, it } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useEditor } from "./useEditor";
import { createProject, makeComponent } from "../model/projects";
it("selects a robot part without selecting its group and restores whole-item selection", () => {
  const p = createProject(),
    r = makeComponent("humanoid", { x: 0, y: 0 }),
    other = makeComponent("robotdog", { x: 200, y: 0 });
  p.groups = [{ id: "group", name: "Robots" }];
  p.items = [
    { ...r, groupId: "group" },
    { ...other, groupId: "group" },
  ];
  const { result } = renderHook(() => useEditor(p));
  act(() => result.current.selectRobotPart(r.id, "left-forearm"));
  expect(result.current.partSelection).toEqual({
    itemId: r.id,
    partId: "left-forearm",
  });
  expect(result.current.selectedIds).toEqual([r.id]);
  expect(result.current.activeRobotControlId).toBe("left-elbow.flexion");
  act(() => result.current.setSelection(r.id));
  expect(result.current.partSelection).toBeNull();
  expect(result.current.selectedIds).toEqual([r.id, other.id]);
});
it("rejects missing parts and clears stale part selection on deletion and project switching", () => {
  const p = createProject(),
    r = makeComponent("humanoid", { x: 0, y: 0 });
  p.items = [r];
  const { result } = renderHook(() => useEditor(p));
  act(() => result.current.selectRobotPart(r.id, "missing"));
  expect(result.current.partSelection).toBeNull();
  act(() => result.current.selectRobotPart(r.id, "head"));
  act(() => result.current.dispatch({ type: "delete", id: r.id }));
  expect(result.current.partSelection).toBeNull();
  act(() => result.current.undo());
  expect(result.current.partSelection).toBeNull();
  act(() => result.current.selectRobotPart(r.id, "head"));
  act(() => result.current.replaceProject(createProject("New"), result.current.committedProject));
  expect(result.current.partSelection).toBeNull();
});

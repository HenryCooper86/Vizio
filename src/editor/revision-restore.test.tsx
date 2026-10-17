import { act, renderHook } from "@testing-library/react";
import { expect, it } from "vitest";
import { useEditor } from "./useEditor";
import { createProject } from "../model/projects";
it("restores a revision with one undo and clears stale selection", () => {
  const p = createProject();
  const { result } = renderHook(() => useEditor(p));
  act(() => result.current.setSelection(p.vehicle?.id ?? "removed"));
  act(() =>
    expect(
      result.current.restoreRevision({ ...p, name: "Earlier concept" }, p),
    ).toBe(true),
  );
  expect(result.current.project.name).toBe("Earlier concept");
  expect(result.current.selection).toBeNull();
  act(() => result.current.undo());
  expect(result.current.project).toBe(p);
});
it("rejects asynchronous restore after an edit even before React rerenders", () => {
  const p = createProject();
  const { result } = renderHook(() => useEditor(p));
  act(() => {
    result.current.dispatch({ type: "rename", name: "New edit" });
    expect(
      result.current.restoreRevision({ ...p, name: "Old revision" }, p),
    ).toBe(false);
  });
  expect(result.current.project.name).toBe("New edit");
});
it("rejects restores during gestures or after changing project", () => {
  const p = createProject();
  const { result } = renderHook(() => useEditor(p));
  act(() => {
    result.current.beginGesture();
    expect(result.current.restoreRevision({ ...p, name: "Old" }, p)).toBe(
      false,
    );
    result.current.cancelGesture();
    result.current.replaceProject(createProject(), result.current.committedProject);
    expect(result.current.restoreRevision({ ...p, name: "Old" }, p)).toBe(
      false,
    );
  });
  expect(result.current.project.id).not.toBe(p.id);
});

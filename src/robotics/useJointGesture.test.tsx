import { expect, it } from "vitest";
import { renderHook, act, fireEvent } from "@testing-library/react";
import { useEditor } from "../editor/useEditor";
import { useJointGesture } from "./useJointGesture";
import { createProject, makeComponent } from "../model/projects";
it("commits one history step per joint gesture and cancels without saving preview", () => {
  const p = createProject(),
    r = makeComponent("humanoid", { x: 0, y: 0 });
  p.items = [r];
  const { result } = renderHook(() => {
    const editor = useEditor(p);
    return { editor, joint: useJointGesture(editor) };
  });
  act(() => {
    result.current.joint.begin(r.id, "left-elbow.flexion");
    result.current.joint.preview(20);
    result.current.joint.preview(60);
  });
  expect(result.current.editor.committedProject).toBe(p);
  expect(result.current.editor.project.items[0]).toMatchObject({
    articulation: { values: { "left-elbow.flexion": 60 } },
  });
  act(() => result.current.joint.commit());
  act(() => result.current.editor.undo());
  expect(result.current.editor.project).toBe(p);
  act(() => {
    result.current.joint.begin(r.id, "left-elbow.flexion");
    result.current.joint.preview(40);
  });
  fireEvent.keyDown(window, { key: "Escape" });
  expect(result.current.editor.project).toBe(p);
});
it("rejects locked robots and discards an in-flight edit on project replacement", () => {
  const p = createProject(),
    r = makeComponent("humanoid", { x: 0, y: 0 });
  p.items = [{ ...r, locked: true }];
  const { result } = renderHook(() => {
    const editor = useEditor(p);
    return { editor, joint: useJointGesture(editor) };
  });
  act(() => {
    result.current.joint.begin(r.id, "left-elbow.flexion");
    result.current.joint.preview(20);
    result.current.joint.commit();
  });
  expect(result.current.editor.project).toBe(p);
  act(() =>
    result.current.editor.dispatch({
      type: "patch",
      id: r.id,
      patch: { locked: false },
    }),
  );
  act(() => {
    result.current.joint.begin(r.id, "left-elbow.flexion");
    result.current.joint.preview(60);
  });
  const next = createProject("New");
  act(() => {
    result.current.editor.cancelGesture();
    result.current.editor.replaceProject(next, result.current.editor.committedProject);
  });
  act(() => result.current.joint.commit());
  expect(result.current.editor.project).toBe(next);
});

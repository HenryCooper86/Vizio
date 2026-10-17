import { act, renderHook } from "@testing-library/react";
import { expect, it } from "vitest";
import { createProject, makeComponent } from "../model/projects";
import { useEditor } from "./useEditor";
import { applyCommand } from "./commands";
import type { SimulationFrame } from "../model/prototyping";

function fixture() {
  const project = createProject();
  project.vehicle = null;
  const arm = makeComponent("robotarm", { x: 0, y: 0 });
  arm.pose3d = { x: 0, y: 1, z: 0, rx: 0, ry: 0, rz: 0, scale: 1 };
  arm.physical = { body: "dynamic", massKg: 3 };
  project.items = [arm];
  const frame = (x: number): SimulationFrame => ({
    poses: { [arm.id]: { ...arm.pose3d!, x } },
    joints: { [arm.id]: { version: 1, values: { "shoulder.pitch": -45 } } },
  });
  return { project, arm, frame };
}

it("keeps preview steps out of the committed document and Reset restores the starting design", () => {
  const { project, arm, frame } = fixture();
  const { result } = renderHook(() => useEditor(project));
  act(() => result.current.beginGesture());
  act(() =>
    result.current.previewGesture({ type: "applySimulation", frame: frame(1) }),
  );
  act(() =>
    result.current.previewGesture({ type: "applySimulation", frame: frame(2) }),
  );
  expect(result.current.project.items[0].pose3d?.x).toBe(2);
  expect(result.current.committedProject).toBe(project);
  expect(result.current.canUndo).toBe(false);
  act(() =>
    result.current.dispatch({
      type: "setPhysicalProfile",
      id: arm.id,
      profile: { body: "dynamic", massKg: 100 },
    }),
  );
  act(() => result.current.cancelGesture());
  expect(result.current.project).toBe(project);
  expect(
    result.current.project.items[0].kind === "component" &&
      result.current.project.items[0].physical?.massKg,
  ).toBe(3);
});

it("keeps the final pose as one undo action regardless of preview step count", () => {
  const { project, frame } = fixture();
  const { result } = renderHook(() => useEditor(project));
  act(() => result.current.beginGesture());
  for (let n = 1; n <= 20; n++)
    act(() =>
      result.current.previewGesture({
        type: "applySimulation",
        frame: frame(n),
      }),
    );
  act(() => result.current.commitGesture());
  expect(result.current.committedProject.items[0].pose3d?.x).toBe(20);
  act(() => result.current.undo());
  expect(result.current.project).toBe(project);
  expect(result.current.canUndo).toBe(false);
  act(() => result.current.redo());
  expect(result.current.project.items[0].pose3d?.x).toBe(20);
});

it("rejects invalid frames atomically and never moves locked objects", () => {
  const { project, arm, frame } = fixture();
  const locked = { ...arm, locked: true };
  expect(
    applyCommand(
      { ...project, items: [locked] },
      { type: "applySimulation", frame: frame(5) },
    ).items[0],
  ).toBe(locked);
  const invalid = frame(5);
  invalid.joints[arm.id].values.nonexistent = 10;
  expect(
    applyCommand(project, { type: "applySimulation", frame: invalid }),
  ).toBe(project);
  const nonfinite = frame(Infinity);
  expect(
    applyCommand(project, { type: "applySimulation", frame: nonfinite }),
  ).toBe(project);
});

it("does not interpret inherited dictionary keys as simulated poses", () => {
  const { project, arm } = fixture();
  arm.id = "toString";
  expect(
    applyCommand(project, {
      type: "applySimulation",
      frame: { poses: {}, joints: {} },
    }),
  ).toBe(project);
  const pose = { ...arm.pose3d!, x: 4 };
  const moved = applyCommand(project, {
    type: "applySimulation",
    frame: { poses: Object.fromEntries([[arm.id, pose]]), joints: {} },
  });
  expect(moved.items[0].pose3d?.x).toBe(4);
});

it("rejects stale project replacement before React rerenders, preserving the intervening edit and history", () => {
  const { project } = fixture();
  const other = createProject("Other");
  const { result } = renderHook(() => useEditor(project));
  act(() => {
    const expected = result.current.committedProject;
    result.current.dispatch({ type: "rename", name: "Local work" });
    expect(result.current.replaceProject(other, expected)).toBe(false);
  });
  expect(result.current.project.name).toBe("Local work");
  expect(result.current.canUndo).toBe(true);
  act(() => result.current.undo());
  expect(result.current.project.name).toBe(project.name);
});

it("keeps a preview owned until Reset before allowing a project transition", () => {
  const { project, frame } = fixture();
  const other = createProject("Other");
  const { result } = renderHook(() => useEditor(project));
  act(() => {
    result.current.beginGesture();
    result.current.previewGesture({ type: "applySimulation", frame: frame(2) });
    expect(result.current.replaceProject(other, project)).toBe(false);
  });
  expect(result.current.project.items[0].pose3d?.x).toBe(2);
  expect(result.current.committedProject).toBe(project);
  expect(result.current.isGesturing).toBe(true);
  act(() => {
    result.current.cancelGesture();
    expect(result.current.replaceProject(other, project)).toBe(true);
  });
  expect(result.current.project).toBe(other);
  expect(result.current.canUndo).toBe(false);
});

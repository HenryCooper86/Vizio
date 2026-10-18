import { expect, it } from "vitest";
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
} from "@testing-library/react";
import { useEditor, type Editor } from "../editor/useEditor";
import { createProject, makeComponent } from "../model/projects";
import { SelectionDeleteButton, ShortcutReference } from "./SelectionActions";

function Harness({ editor }: { editor: Editor }) {
  return (
    <div>
      <SelectionDeleteButton editor={editor} />
      <ShortcutReference />
    </div>
  );
}

function studio() {
  const project = createProject();
  const camera = makeComponent("camera", { x: 0, y: 0 });
  const locked = makeComponent("lidar", { x: 220, y: 0 });
  locked.locked = true;
  project.items = [camera, locked];
  const hook = renderHook(() => useEditor(project));
  const view = render(<Harness editor={hook.result.current} />);
  const sync = () => view.rerender(<Harness editor={hook.result.current} />);
  return { hook, sync, camera, locked };
}

it("disables toolbar removal until something is selected", () => {
  const { hook, sync } = studio();
  expect(
    screen.getByRole("button", { name: "Delete selection" }),
  ).toBeDisabled();
  act(() =>
    hook.result.current.setSelection(hook.result.current.project.items[0].id),
  );
  sync();
  expect(
    screen.getByRole("button", { name: "Delete selection" }),
  ).toBeEnabled();
});

it("deletes from the canvas surface and reports what happened", () => {
  const { hook, sync, camera } = studio();
  act(() => hook.result.current.setSelection(camera.id));
  sync();
  fireEvent.click(screen.getByRole("button", { name: "Delete selection" }));
  sync();
  expect(
    hook.result.current.project.items.some((i) => i.id === camera.id),
  ).toBe(false);
  expect(screen.getByRole("status")).toHaveTextContent("Removed 1 object.");
});

it("keeps a locked selection visible with an explicit explanation", () => {
  const { hook, sync, locked } = studio();
  act(() => hook.result.current.setSelection(locked.id));
  sync();
  fireEvent.click(screen.getByRole("button", { name: "Delete selection" }));
  sync();
  expect(
    hook.result.current.project.items.some((i) => i.id === locked.id),
  ).toBe(true);
  expect(screen.getByRole("status")).toHaveTextContent(
    "1 locked object was kept — unlock it to delete it.",
  );
  fireEvent.click(screen.getByRole("button", { name: "Dismiss message" }));
  sync();
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
});

it("explains robot part selection and offers the whole asset", () => {
  const project = createProject();
  const robot = makeComponent("humanoid", { x: 0, y: 0 });
  project.items = [robot];
  const hook = renderHook(() => useEditor(project));
  const view = render(<Harness editor={hook.result.current} />);
  act(() => hook.result.current.selectRobotPart(robot.id, "head"));
  view.rerender(<Harness editor={hook.result.current} />);
  fireEvent.click(screen.getByRole("button", { name: "Delete selection" }));
  view.rerender(<Harness editor={hook.result.current} />);
  expect(hook.result.current.project.items).toHaveLength(1);
  expect(screen.getByRole("status")).toHaveTextContent(/body part/);
  fireEvent.click(
    screen.getByRole("button", { name: `Select ${robot.label}` }),
  );
  expect(hook.result.current.partSelection).toBeNull();
  expect(hook.result.current.selectedIds).toEqual([robot.id]);
});

it("opens the shortcut reference from the canvas surface", () => {
  studio();
  const toggle = screen.getByRole("button", { name: "Keyboard shortcuts" });
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(toggle);
  const reference = screen.getByRole("dialog", { name: "Keyboard shortcuts" });
  expect(reference).toHaveTextContent("Remove the selection");
  fireEvent.keyDown(window, { key: "Escape" });
  expect(
    screen.queryByRole("dialog", { name: "Keyboard shortcuts" }),
  ).not.toBeInTheDocument();
});

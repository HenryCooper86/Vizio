import { expect, it, vi } from "vitest";
import { act, render, fireEvent, waitFor } from "@testing-library/react";
import { IDBFactory } from "fake-indexeddb";
import App from "../App";
import type { Editor } from "./useEditor";
import { createProject, makeComponent } from "../model/projects";
import { createProjectRepository } from "../storage/repository";
const observed = vi.hoisted(() => ({ editor: null as Editor | null }));
vi.mock("./useEditor", async (original) => {
  const actual = await original<typeof import("./useEditor")>();
  return {
    ...actual,
    useEditor: (p: Parameters<typeof actual.useEditor>[0]) => {
      const editor = actual.useEditor(p);
      observed.editor = editor;
      return editor;
    },
  };
});
it("does not delete, duplicate or nudge a robot while a body part is selected", async () => {
  const project = createProject(),
    robot = makeComponent("humanoid", { x: 100, y: 100 });
  project.items = [robot];
  const factory = new IDBFactory();
  const repository = createProjectRepository(factory, localStorage);
  await repository.save(project);
  repository.remember(project.id);
  vi.stubGlobal("indexedDB", factory);
  render(<App />);
  await waitFor(() => expect(observed.editor).not.toBeNull());
  act(() => observed.editor!.selectRobotPart(robot.id, "left-forearm"));
  const before = observed.editor!.project;
  fireEvent.keyDown(window, { key: "Delete" });
  fireEvent.keyDown(window, { key: "d", ctrlKey: true });
  fireEvent.keyDown(window, { key: "ArrowLeft" });
  expect(observed.editor!.project).toBe(before);
  act(() => observed.editor!.setSelection(robot.id));
  fireEvent.keyDown(window, { key: "ArrowLeft" });
  expect(observed.editor!.project.items[0].x).toBe(99);
});

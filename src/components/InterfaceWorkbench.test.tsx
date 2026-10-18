import { expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IDBFactory } from "fake-indexeddb";
import { useEditor } from "../editor/useEditor";
import { createProject, makeComponent } from "../model/projects";
import { InterfaceWorkbench } from "./InterfaceWorkbench";

it("advances guided completion across unsaved fields without requiring a save after each", async () => {
  vi.stubGlobal("indexedDB", new IDBFactory());
  const project = createProject("Guided interface");
  const camera = makeComponent("camera", { x: 100, y: 100 });
  const board = makeComponent("rdkx5", { x: 400, y: 100 });
  project.items = [camera, board];
  project.connections = [
    {
      id: "video",
      source: camera.id,
      target: board.id,
      kind: "data",
      technology: "Ethernet",
      label: "Video",
      color: "#246BCE",
      arrow: true,
    },
  ];
  function Harness() {
    const editor = useEditor(project);
    return <InterfaceWorkbench editor={editor} />;
  }
  render(<Harness />);
  const user = userEvent.setup();
  const next = screen.getByRole("button", {
    name: "Complete next missing declaration",
  });
  await user.click(next);
  expect(
    screen.getByRole("combobox", { name: "Source direction" }),
  ).toHaveFocus();
  await user.selectOptions(
    screen.getByRole("combobox", { name: "Source direction" }),
    "output",
  );
  await user.click(next);
  expect(
    screen.getByRole("textbox", { name: "Source evidence source" }),
  ).toHaveFocus();
  await user.type(
    screen.getByRole("textbox", { name: "Source evidence source" }),
    "Camera datasheet",
  );
  await user.click(next);
  expect(
    screen.getByRole("combobox", { name: "Target direction" }),
  ).toHaveFocus();
});

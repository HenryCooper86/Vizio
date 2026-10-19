import { expect, it } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AssemblyInterfacesPanel } from "./AssemblyInterfacesPanel";
import { createProject, makeComponent } from "../model/projects";
import type { Project } from "../model/types";
import { useEditor, type Editor } from "../editor/useEditor";

function boundaryProject() {
  const lidar = makeComponent("lidar", { x: 0, y: 0 });
  const ecu = makeComponent("ecu", { x: 200, y: 0 });
  const project: Project = {
    ...createProject("Workspace"),
    items: [lidar, ecu],
    assemblies: [
      {
        id: "asm-1",
        name: "Roof pod",
        itemIds: [lidar.id, ecu.id],
        ports: [
          { id: "bp-data", label: "Pod data", itemId: lidar.id, portId: "video" },
          { id: "bp-power", label: "Pod power", itemId: lidar.id, portId: "power-in" },
        ],
      },
    ],
  };
  return { project, lidar, ecu };
}

function setup(project: Project) {
  let editor!: Editor;
  function Harness() {
    editor = useEditor(project);
    return <AssemblyInterfacesPanel editor={editor} />;
  }
  return { ...render(<Harness />), editor: () => editor, user: userEvent.setup() };
}

it("rebinds a boundary to a real member endpoint with undo and redo", async () => {
  const { project, ecu } = boundaryProject();
  const harness = setup(project);
  await harness.user.selectOptions(screen.getByLabelText("Endpoint component for Pod data"), ecu.id);
  expect(harness.editor().committedProject.assemblies![0].ports[0]).toMatchObject({
    id: "bp-data", itemId: ecu.id, portId: "power-in",
  });
  await harness.user.selectOptions(screen.getByLabelText("Endpoint port for Pod data"), "can");
  expect(harness.editor().committedProject.assemblies![0].ports[0].portId).toBe("can");
  act(() => harness.editor().undo());
  expect(harness.editor().committedProject.assemblies![0].ports[0].portId).toBe("power-in");
  act(() => harness.editor().redo());
  expect(harness.editor().committedProject.assemblies![0].ports[0].portId).toBe("can");
  expect(harness.editor().committedProject.items).toEqual(project.items);
  harness.unmount();
});

it("rejects duplicate exposed endpoints without changing the document", async () => {
  const { project } = boundaryProject();
  const harness = setup(project);
  await harness.user.selectOptions(screen.getByLabelText("Endpoint port for Pod data"), "power-in");
  expect(harness.editor().committedProject).toBe(project);
  expect(screen.getByRole("alert")).toBeVisible();
  harness.unmount();
});

it("preserves complete typed labels and boundary names", async () => {
  const { project } = boundaryProject();
  const harness = setup(project);
  await harness.user.click(screen.getByRole("button", { name: "Rename Roof pod" }));
  const name = screen.getByLabelText("Rename assembly boundary");
  await harness.user.clear(name);
  await harness.user.type(name, "Sensor mast");
  await harness.user.click(screen.getByRole("button", { name: "Confirm boundary rename" }));
  const label = screen.getByLabelText("Boundary label for Pod data");
  await harness.user.clear(label);
  await harness.user.type(label, "Mast stream{Enter}");
  expect(harness.editor().committedProject.assemblies![0]).toMatchObject({
    id: "asm-1", name: "Sensor mast",
    ports: [{ id: "bp-data", label: "Mast stream" }, { id: "bp-power", label: "Pod power" }],
  });
  harness.unmount();
});

it("adds real endpoints and removes only metadata, with one undo restoring the boundary", async () => {
  const { project, ecu } = boundaryProject();
  const harness = setup(project);
  await harness.user.click(screen.getByRole("button", { name: "Add boundary port to Roof pod" }));
  await harness.user.selectOptions(screen.getByLabelText("New endpoint component"), ecu.id);
  await harness.user.selectOptions(screen.getByLabelText("New endpoint port"), "can");
  await harness.user.click(screen.getByRole("button", { name: "Confirm new boundary port" }));
  const beforeRemoval = harness.editor().committedProject;
  expect(beforeRemoval.assemblies![0].ports.map(port => [port.itemId, port.portId])).toEqual([
    [project.items[0].id, "video"], [project.items[0].id, "power-in"], [ecu.id, "can"],
  ]);
  await harness.user.click(screen.getByRole("button", { name: "Remove Roof pod boundary" }));
  expect(harness.editor().committedProject).toBe(beforeRemoval);
  await harness.user.click(screen.getByRole("button", { name: "Confirm remove Roof pod boundary" }));
  expect(harness.editor().committedProject.assemblies ?? []).toEqual([]);
  expect(harness.editor().committedProject.items).toEqual(project.items);
  act(() => harness.editor().undo());
  expect(harness.editor().committedProject.assemblies).toEqual(beforeRemoval.assemblies);
  harness.unmount();
});

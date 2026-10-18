import { expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IDBFactory } from "fake-indexeddb";
import { AssembliesPanel } from "./AssembliesPanel";
import { createAssemblyStore } from "../assemblies/store";
import { createModelRepository } from "../assets/modelStore";
import { buildAssemblyBundle } from "../assemblies/assemblyFile";
import { applyCommand, type Command } from "../editor/commands";
import { createProject, makeComponent } from "../model/projects";
import type { Project } from "../model/types";
import type { Editor } from "../editor/useEditor";

function fakeEditor(
  project: Project,
  selectedIds: string[],
  isGesturing = false,
) {
  const dispatch = vi.fn(
    (command: Command) => applyCommand(project, command) as Project,
  );
  const setSelection = vi.fn();
  const editor = {
    project,
    selectedIds,
    isGesturing,
    dispatch,
    setSelection,
  } as unknown as Editor;
  return { dispatch, setSelection, editor };
}

function glb(json = '{"asset":{"version":"2.0"}}'): ArrayBuffer {
  const text = new TextEncoder().encode(json);
  const padding = (4 - (text.length % 4)) % 4;
  const bytes = new Uint8Array(20 + text.length + padding);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, bytes.length, true);
  view.setUint32(12, text.length + padding, true);
  view.setUint32(16, 0x4e4f534a, true);
  bytes.set(text, 20);
  for (let index = 0; index < padding; index++)
    bytes[20 + text.length + index] = 0x20;
  return bytes.buffer;
}

/** Renders the panel against a real (fake-IDB) device. `select` picks how
 * many source components the editor has selected. */
function setup(select = 0) {
  const lidar = makeComponent("lidar", { x: 100, y: 100 });
  const ecu = makeComponent("ecu", { x: 300, y: 100 });
  const source = {
    ...createProject("Source"),
    items: [lidar, ecu],
  } as Project;
  const target = {
    ...createProject("Workspace"),
    items: [],
  } as Project;
  const selectedIds = [lidar.id, ecu.id].slice(0, select);
  const fake = fakeEditor(select ? source : target, selectedIds);
  const factory = new IDBFactory();
  const modelFactory = new IDBFactory();
  const view = render(
    <AssembliesPanel
      editor={fake.editor}
      store={createAssemblyStore(factory)}
      modelRepository={createModelRepository(modelFactory)}
    />,
  );
  return {
    ...fake,
    view,
    user: userEvent.setup(),
    store: createAssemblyStore(factory),
    modelRepository: createModelRepository(modelFactory),
    source,
    target,
    selectedIds,
  };
}

it("explains what a valid selection needs before anything is saved", async () => {
  const { view } = setup();
  const notice = await screen.findByText(/Select one or more components/i);
  expect(notice).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Save selection" })).toBeDisabled();
  view.unmount();
});

it("saves the selection under a chosen name and persists it on the device", async () => {
  const { view, user, store } = setup(1);
  await user.type(screen.getByLabelText("Assembly name"), "Roof pod");
  await user.click(screen.getByRole("button", { name: "Save selection" }));

  expect(await screen.findByText("Roof pod")).toBeInTheDocument();
  expect(await screen.findByText(/1 part/)).toBeInTheDocument();
  // Persisted: a second store over the same device storage lists it.
  expect((await store.list()).map((r) => r.name)).toEqual(["Roof pod"]);
  view.unmount();
});

it("derives a name from the selection when the field is left blank", async () => {
  const { view } = setup(2);
  await userEvent
    .setup()
    .click(screen.getByRole("button", { name: "Save selection" }));
  expect(await screen.findByText("2-part assembly")).toBeInTheDocument();
  view.unmount();
});

it("inserts a copy through one atomic command and selects it", async () => {
  const { view, dispatch, setSelection, source, target } = setup(1);
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Save selection" }));
  await user.click(
    await screen.findByRole("button", { name: "Insert 1-part assembly" }),
  );

  expect(dispatch).toHaveBeenCalledTimes(1);
  const command = dispatch.mock.calls[0][0];
  if (command.type !== "insertAssembly") throw Error("expected insertAssembly");
  expect(command.items).toHaveLength(1);
  expect(command.items[0].id).not.toBe(source.items[0].id);
  expect(setSelection).toHaveBeenCalledWith(command.items[0].id);
  expect(await screen.findByText(/Inserted “1-part assembly”/)).toBeVisible();
  const inserted = applyCommand(target, command);
  expect(inserted.items).toHaveLength(command.items.length);
  view.unmount();
});

it("disables saving while a gesture owns the editor, even with a selection", async () => {
  const project = {
    ...createProject("Workspace"),
    items: [makeComponent("lidar", { x: 0, y: 0 })],
  } as Project;
  const dispatch = vi.fn(() => project);
  const editor = {
    project,
    selectedIds: [project.items[0].id],
    isGesturing: true,
    dispatch,
    setSelection: vi.fn(),
  } as unknown as Editor;
  render(
    <AssembliesPanel
      editor={editor}
      store={createAssemblyStore(new IDBFactory())}
      modelRepository={createModelRepository(new IDBFactory())}
    />,
  );
  const save = await screen.findByRole("button", { name: "Save selection" });
  expect(save).toBeDisabled();
  fireEvent.click(save);
  await waitFor(() =>
    expect(screen.queryByText(/Saved “/)).not.toBeInTheDocument(),
  );
  expect(dispatch).not.toHaveBeenCalled();
});

it("renames and deletes with explicit confirmation", async () => {
  const { view } = setup(1);
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Save selection" }));
  await screen.findByText("1-part assembly");

  await user.click(
    screen.getByRole("button", { name: "Rename 1-part assembly" }),
  );
  const field = screen.getByLabelText("Rename assembly");
  await user.clear(field);
  await user.type(field, "Sensor mast");
  await user.click(screen.getByRole("button", { name: "Confirm rename" }));
  expect(await screen.findByText("Sensor mast")).toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "Delete Sensor mast" }));
  // Nothing is removed until the confirmation answers.
  expect(screen.getByText("Sensor mast")).toBeInTheDocument();
  await user.click(
    screen.getByRole("button", { name: "Confirm delete Sensor mast" }),
  );
  await waitFor(() =>
    expect(screen.queryByText("Sensor mast")).not.toBeInTheDocument(),
  );
  expect(screen.getByText(/No saved assemblies yet/)).toBeInTheDocument();
  view.unmount();
});

it("imports a portable file into the gallery", async () => {
  const { view, modelRepository } = setup();
  const recipe = {
    id: "r-import",
    name: "Traveling pod",
    createdAt: "2026-10-01T00:00:00.000Z",
    updatedAt: "2026-10-01T00:00:00.000Z",
    items: [makeComponent("lidar", { x: 0, y: 0 })],
    connections: [],
    groups: [],
    modelIds: [],
  };
  const { bundle } = await buildAssemblyBundle(recipe, {
    load: async () => {
      throw Error("no models");
    },
  });
  const file = new File([JSON.stringify(bundle)], "pod.assembly.vizio.json", {
    type: "application/json",
  });
  await userEvent
    .setup()
    .upload(screen.getByLabelText("Import assembly file"), file);

  expect(await screen.findByText("Traveling pod")).toBeInTheDocument();
  expect(await screen.findByText(/Imported “Traveling pod”/)).toBeVisible();
  expect(await modelRepository.list()).toEqual([]);
  view.unmount();
});

it("shows import failures inline and keeps the gallery intact", async () => {
  const { view } = setup(1);
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Save selection" }));
  await screen.findByText("1-part assembly");

  const file = new File(["{not json"], "broken.json", {
    type: "application/json",
  });
  await user.upload(screen.getByLabelText("Import assembly file"), file);
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent(/not valid JSON/);
  expect(screen.getByText("1-part assembly")).toBeInTheDocument();
  view.unmount();
});

it("reports when device storage cannot be read", async () => {
  const project = { ...createProject("Workspace"), items: [] } as Project;
  const editor = fakeEditor(project, []).editor;
  render(
    <AssembliesPanel
      editor={editor}
      store={createAssemblyStore(undefined)}
      modelRepository={createModelRepository(new IDBFactory())}
    />,
  );
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent(/unavailable/i);
});

it("notifies model listeners after an import restores models", async () => {
  const seedRepository = createModelRepository(new IDBFactory());
  const meta = await seedRepository.save({
    name: "Pod",
    kind: "component",
    bytes: glb(),
  });
  const custom = makeComponent("custom", { x: 0, y: 0 }, meta.id);
  const recipe = {
    id: "r-models",
    name: "Custom traveler",
    createdAt: "2026-10-01T00:00:00.000Z",
    updatedAt: "2026-10-01T00:00:00.000Z",
    items: [custom],
    connections: [],
    groups: [],
    modelIds: [meta.id],
  };
  const { bundle } = await buildAssemblyBundle(recipe, seedRepository);

  const project = { ...createProject("Workspace"), items: [] } as Project;
  const editor = fakeEditor(project, []).editor;
  const onModelsChange = vi.fn();
  // Import happens on a fresh device: same recipe, empty model store.
  const device = new IDBFactory();
  const view = render(
    <AssembliesPanel
      editor={editor}
      store={createAssemblyStore(device)}
      modelRepository={createModelRepository(device)}
      onModelsChange={onModelsChange}
    />,
  );
  const file = new File([JSON.stringify(bundle)], "pod.vizio.json", {
    type: "application/json",
  });
  await userEvent
    .setup()
    .upload(screen.getByLabelText("Import assembly file"), file);
  await screen.findByText("Custom traveler");
  expect(onModelsChange).toHaveBeenCalledTimes(1);
  // The model bytes landed atomically in the same device database.
  const storedModels = await createModelRepository(device).list();
  expect(storedModels.map((m) => m.id)).toEqual([meta.id]);
  view.unmount();
});

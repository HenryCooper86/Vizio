import { expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IDBFactory } from "fake-indexeddb";
import { ProjectDialog } from "./ProjectDialog";
import {
  createModelRepository,
  registerModel,
  forgetModel,
  type StoredModel,
} from "../assets/modelStore";
import { createProject, makeVehicle, makeComponent } from "../model/projects";
import { buildConceptBundle } from "../export/bundle";
import { createRepository } from "../storage/repository";
import type { ProjectsController } from "../storage/useProjects";

it("does not open or save a mounted bundle when model restoration fails against conflicting destination geometry", async () => {
  const bytes = new ArrayBuffer(64),
    header = new DataView(bytes);
  header.setUint32(0, 0x46546c67, true);
  header.setUint32(4, 2, true);
  header.setUint32(8, 64, true);
  const model: StoredModel = {
    id: "failed-restore-platform",
    name: "Source platform",
    kind: "vehicle",
    createdAt: new Date().toISOString(),
    bytes,
    sizeBytes: 64,
    mounts: [
      {
        id: "bench",
        label: "Source bench",
        accepts: ["camera"],
        anchor: { top: { x: 15, y: 25 }, side: { x: 15, y: 25 } },
        orientation: { top: 0, side: 0 },
        pose: { x: 0, y: 0.7, z: 0, rx: 0, ry: 0, rz: 0 },
      },
    ],
  };
  registerModel({
    ...model,
    mounts: [
      {
        ...model.mounts![0],
        anchor: { top: { x: 90, y: 90 }, side: { x: 90, y: 90 } },
      },
    ],
  });
  const p = createProject("Import failure probe");
  p.vehicle = makeVehicle("custom", "top", model.id);
  const camera = makeComponent("camera", { x: 0, y: 0 });
  camera.mount = { hostId: p.vehicle.id, mountId: "bench" };
  p.items = [camera];
  const { bundle } = await buildConceptBundle(p, { load: async () => model });
  const text = JSON.stringify(bundle),
    file = new File([text], "probe.vizio.json", { type: "application/json" });
  Object.defineProperty(file, "text", { value: async () => text });
  const repository = createRepository(localStorage),
    open = vi.fn((project) => {
      repository.save(project);
      return true;
    });
  const projects = {
    projects: [],
    unreadable: [],
    error: "",
    open,
  } as unknown as ProjectsController;
  const models = createModelRepository(new IDBFactory());
  vi.spyOn(models, "restore").mockRejectedValue(Error("Storage full"));
  render(
    <ProjectDialog
      active="other"
      projects={projects}
      modelStore={{ repository: models, refresh: vi.fn() }}
      onClose={vi.fn()}
    />,
  );
  await userEvent
    .setup()
    .upload(screen.getByLabelText("Import project file"), file);
  await waitFor(() => expect(models.restore).toHaveBeenCalled());
  await waitFor(() =>
    expect(screen.getByRole("alert")).toHaveTextContent(
      /restore|Storage full/i,
    ),
  );
  expect(open).not.toHaveBeenCalled();
  expect(repository.list().projects).toEqual([]);
  forgetModel(model.id);
});

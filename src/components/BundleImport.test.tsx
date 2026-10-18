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
import { createProjectRepository } from "../storage/repository";
import type { ProjectsController } from "../storage/useProjects";
import type { Project } from "../model/types";

it("does not open or save a mounted bundle when model restoration fails against conflicting destination geometry", async () => {
  const bytes = new ArrayBuffer(64),
    header = new DataView(bytes);
  header.setUint32(0, 0x46546c67, true);
  header.setUint32(4, 2, true);
  header.setUint32(8, 64, true);
  header.setUint32(12, 44, true);
  header.setUint32(16, 0x4e4f534a, true);
  new Uint8Array(bytes, 20).fill(32);
  new Uint8Array(bytes, 20).set(new TextEncoder().encode('{"asset":{"version":"2.0"}}'));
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
  const destination: StoredModel = {
    ...model,
    mounts: [
      {
        ...model.mounts![0],
        anchor: { top: { x: 90, y: 90 }, side: { x: 90, y: 90 } },
      },
    ],
  };
  registerModel(destination);
  const p = createProject("Import failure probe");
  p.vehicle = makeVehicle("custom", "top", model.id);
  const camera = makeComponent("camera", { x: 0, y: 0 });
  camera.mount = { hostId: p.vehicle.id, mountId: "bench" };
  p.items = [camera];
  const { bundle } = await buildConceptBundle(p, { load: async () => model });
  const text = JSON.stringify(bundle),
    file = new File([text], "probe.vizio.json", { type: "application/json" });
  Object.defineProperty(file, "text", { value: async () => text });
  const repository = createProjectRepository(new IDBFactory(), localStorage),
    open = vi.fn(async (project: Project) => {
      await repository.save(project);
      return true;
    });
  const projects = {
    projects: [],
    unreadable: [],
    preservedOriginals: [],
    backups: [],
    error: "",
    open,
  } as unknown as ProjectsController;
  const models = createModelRepository(new IDBFactory(), { maxCount: 1 });
  await models.restore(destination);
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
  await waitFor(() =>
    expect(screen.getByRole("alert")).toHaveTextContent(
      /restore|Storage full/i,
    ),
  );
  expect(open).not.toHaveBeenCalled();
  expect((await repository.list()).projects).toEqual([]);
  expect((await models.load(model.id)).mounts).toEqual(destination.mounts);
  expect((await models.list()).map((meta) => meta.id)).toEqual([model.id]);
  forgetModel(model.id);
});

import { expect, it } from "vitest";
import { IDBFactory } from "fake-indexeddb";
import {
  createModelRepository,
  forgetModel,
  modelMeta,
  type StoredModel,
} from "../assets/modelStore";
import { createProject, makeVehicle, makeComponent } from "../model/projects";
import { createProjectRepository, initialProject } from "./repository";
import { initializeModels } from "./bootstrap";
import { parseProject } from "../model/schema";

it("loads uploaded mount metadata before reopening a saved mounted project after startup", async () => {
  const json = new TextEncoder().encode('{"asset":{"version":"2.0"}}');
  const padding = (4 - (json.length % 4)) % 4;
  const bytes = new Uint8Array(20 + json.length + padding);
  const header = new DataView(bytes.buffer);
  header.setUint32(0, 0x46546c67, true);
  header.setUint32(4, 2, true);
  header.setUint32(8, bytes.length, true);
  header.setUint32(12, json.length + padding, true);
  header.setUint32(16, 0x4e4f534a, true);
  bytes.set(json, 20);
  bytes.fill(0x20, 20 + json.length);
  const model: StoredModel = {
    id: "startup-platform",
    name: "Platform",
    kind: "vehicle",
    createdAt: new Date().toISOString(),
    bytes: bytes.buffer,
    sizeBytes: bytes.byteLength,
    mounts: [
      {
        id: "custom-bench",
        label: "Custom bench",
        accepts: ["camera"],
        anchor: { top: { x: 25, y: 25 }, side: { x: 25, y: 25 } },
        orientation: { top: 0, side: 0 },
        pose: { x: 0, y: 0.4, z: 0, rx: 0, ry: 0, rz: 0 },
      },
    ],
  };
  const models = createModelRepository(new IDBFactory());
  await models.restore(model);
  const p = createProject("Saved custom platform");
  p.vehicle = makeVehicle("custom", "top", model.id);
  const camera = makeComponent("camera", { x: 0, y: 0 });
  camera.mount = { hostId: p.vehicle.id, mountId: "custom-bench" };
  p.items = [camera];
  const valid = parseProject(p, new Map([[model.id, model.mounts]]));
  localStorage.setItem(`vizio.project.${p.id}`, JSON.stringify(valid));
  const repository = createProjectRepository(new IDBFactory(), localStorage);
  repository.remember(p.id);
  forgetModel(model.id);
  await initializeModels(models);
  expect((await initialProject(repository)).project.id).toBe(p.id);
  expect((await repository.load(p.id))!.project.items[0]).toMatchObject({
    x: valid.items[0].x,
    y: valid.items[0].y,
    mount: camera.mount,
  });
  forgetModel(model.id);
});
it("continues opening built-in concepts when model storage is unavailable", async () => {
  await expect(
    initializeModels({
      list: async () => {
        throw Error("Storage unavailable");
      },
    }),
  ).resolves.toBeUndefined();
});

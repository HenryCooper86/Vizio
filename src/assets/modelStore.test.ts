import { beforeEach, expect, it } from "vitest";
import { IDBFactory } from "fake-indexeddb";
import {
  createModelRepository,
  registerModel,
  registerModels,
  forgetModel,
  modelMeta,
  customModelsOf,
  validateGlb,
  MODEL_LIMIT_COUNT,
} from "./modelStore";

function glb(bytes = 64): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes);
  const view = new DataView(buffer);
  view.setUint32(0, 0x46546c67, true); // "glTF"
  view.setUint32(4, 2, true);
  view.setUint32(8, bytes, true);
  return buffer;
}

beforeEach(() => {
  registerModels([]);
});

it("round-trips an uploaded model through device storage", async () => {
  const repository = createModelRepository(new IDBFactory());
  const saved = await repository.save({
    name: "Cargo pod",
    kind: "vehicle",
    bytes: glb(),
  });
  expect(saved.id).toMatch(/[\w-]{8,}/);
  const listed = await repository.list();
  expect(listed).toEqual([saved]);
  const loaded = await repository.load(saved.id);
  expect(loaded.bytes.byteLength).toBe(64);
  expect(loaded.kind).toBe("vehicle");
  await repository.remove(saved.id);
  expect(await repository.list()).toEqual([]);
  await expect(repository.load(saved.id)).rejects.toThrow(/not available/);
});

it("rejects files that are not glTF 2.0 binary containers or exceed the cap", async () => {
  const notGlb = new ArrayBuffer(64);
  expect(() => validateGlb(notGlb)).toThrow(/Only binary glTF/);
  const truncated = new ArrayBuffer(40);
  new DataView(truncated).setUint32(0, 0x46546c67, true);
  new DataView(truncated).setUint32(4, 2, true);
  new DataView(truncated).setUint32(8, 1000, true);
  expect(() => validateGlb(truncated)).toThrow(/truncated/);
  expect(() => validateGlb(glb(), 32)).toThrow(/under 0 MB|simplify/i);
  expect(() => validateGlb(new ArrayBuffer(8))).toThrow(/too small/);
  const v1 = new ArrayBuffer(64);
  new DataView(v1).setUint32(0, 0x46546c67, true);
  new DataView(v1).setUint32(4, 1, true);
  expect(() => validateGlb(v1)).toThrow(/glTF 2.0/);
  await expect(
    createModelRepository(new IDBFactory()).save({
      name: "Bad",
      kind: "component",
      bytes: notGlb,
    }),
  ).rejects.toThrow(/Only binary glTF/);
});

it("caps stored model count per device", async () => {
  const repository = createModelRepository(new IDBFactory(), {
    maxCount: 1,
  });
  await repository.save({ name: "One", kind: "component", bytes: glb() });
  await expect(
    repository.save({ name: "Two", kind: "component", bytes: glb() }),
  ).rejects.toThrow(new RegExp(`at most ${MODEL_LIMIT_COUNT}|at most 1`));
});

it("restores bundled models under their original id", async () => {
  const repository = createModelRepository(new IDBFactory());
  const bytes = glb(48);
  const meta = await repository.restore({
    id: "keep-me",
    name: "Bundled pod",
    kind: "component",
    createdAt: "2026-10-10T03:00:00.000Z",
    bytes,
    sizeBytes: 48,
    preview: "data:image/png;base64,AAA",
  });
  expect(meta.id).toBe("keep-me");
  expect(meta.preview).toBe("data:image/png;base64,AAA");
  expect((await repository.list()).map((m) => m.id)).toEqual(["keep-me"]);
  const loaded = await repository.load("keep-me");
  expect(loaded.bytes.byteLength).toBe(48);
  await expect(
    repository.restore({
      id: "bad",
      name: "Bad",
      kind: "component",
      createdAt: "2026-10-10T03:00:00.000Z",
      bytes: new ArrayBuffer(30),
      sizeBytes: 30,
    }),
  ).rejects.toThrow(/glTF|too small/);
});

it("mirrors metadata in the synchronous registry", () => {
  const meta = {
    id: "m1",
    name: "Sensor pod",
    kind: "component" as const,
    createdAt: "2026-10-10T00:00:00.000Z",
    sizeBytes: 2048,
  };
  expect(modelMeta("m1")).toBeNull();
  registerModel(meta);
  expect(modelMeta("m1")?.name).toBe("Sensor pod");
  expect(customModelsOf("component").map((m) => m.id)).toEqual(["m1"]);
  registerModel({ ...meta, id: "m2", kind: "vehicle" });
  expect(customModelsOf("vehicle").map((m) => m.id)).toEqual(["m2"]);
  registerModels([meta]);
  expect(customModelsOf()).toEqual([meta]);
  forgetModel("m1");
  expect(modelMeta("m1")).toBeNull();
});

it("updates a platform's mount layout without touching its bytes", async () => {
  const repository = createModelRepository(new IDBFactory());
  const saved = await repository.save({
    name: "Pod",
    kind: "vehicle",
    bytes: glb(),
  });
  const mounts = [
    {
      id: "bow",
      label: "Bow",
      accepts: ["camera"],
      anchor: { top: { x: 50, y: 10 }, side: { x: 90, y: 40 } },
      orientation: { top: 0, side: 0 },
      pose: { x: 0, y: 0.9, z: -2.1, rx: 0, ry: 0, rz: 0 },
    },
  ];
  const updated = await repository.updateMounts(saved.id, mounts as never);
  expect(updated?.mounts).toEqual(mounts);
  expect((await repository.list())[0].mounts).toEqual(mounts);
  const loaded = await repository.load(saved.id);
  expect(loaded.bytes.byteLength).toBe(64);
  expect(await repository.updateMounts("ghost", mounts as never)).toBeNull();
});

import { beforeEach, expect, it } from "vitest";
import { IDBFactory, type IDBDatabase } from "fake-indexeddb";
import {
  createModelRepository,
  parseStoredModel,
  safeModelPreview,
  registerModel,
  registerModels,
  forgetModel,
  modelMeta,
  customModelsOf,
  validateGlb,
  MODEL_LIMIT_COUNT,
  type StoredModel,
} from "./modelStore";
import { createAssemblyStore } from "../assemblies/store";
import { makeComponent } from "../model/projects";
import { bytesToBase64Url } from "../export/base64url";

/** A real minimal glTF 2.0 container: header plus one padded JSON chunk. */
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

function model(id: string, name: string): StoredModel {
  const bytes = glb(
    JSON.stringify({ asset: { version: "2.0" }, extras: name }),
  );
  return {
    id,
    name,
    kind: "component",
    createdAt: "2026-10-10T00:00:00.000Z",
    bytes,
    sizeBytes: bytes.byteLength,
  };
}

beforeEach(() => {
  registerModels([]);
});

it("round-trips an uploaded model through device storage", async () => {
  const repository = createModelRepository(new IDBFactory());
  const bytes = glb();
  const saved = await repository.save({
    name: "Cargo pod",
    kind: "vehicle",
    bytes,
  });
  expect(saved.id).toMatch(/[\w-]{8,}/);
  const listed = await repository.list();
  expect(listed).toEqual([saved]);
  const loaded = await repository.load(saved.id);
  expect(loaded.bytes.byteLength).toBe(bytes.byteLength);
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

it("requires a well-formed JSON chunk without external resources", () => {
  const zeros = new ArrayBuffer(64);
  const view = new DataView(zeros);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, 64, true);
  view.setUint32(12, 40, true);
  view.setUint32(16, 0x4e4f534a, true);
  expect(() => validateGlb(zeros)).toThrow(/not valid JSON/);
  expect(() =>
    validateGlb(
      glb('{"asset":{"version":"2.0"},"buffers":[{"uri":"scene.bin"}]}'),
    ),
  ).toThrow(/external files/);
  expect(() =>
    validateGlb(
      glb(
        '{"asset":{"version":"2.0"},"images":[{"uri":"https://evil.example/t.png"}]}',
      ),
    ),
  ).toThrow(/external files/);
  // Embedded (data URI) resources stay allowed, as does a plain scene.
  expect(() =>
    validateGlb(
      glb(
        '{"asset":{"version":"2.0"},"images":[{"uri":"data:image/png;base64,iVBOR"}]}',
      ),
    ),
  ).not.toThrow();
  expect(() => validateGlb(glb())).not.toThrow();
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
  const bytes = glb();
  const meta = await repository.restore({
    id: "keep-me",
    name: "Bundled pod",
    kind: "component",
    createdAt: "2026-10-10T03:00:00.000Z",
    bytes,
    sizeBytes: bytes.byteLength,
    preview: "data:image/png;base64,AAA",
  });
  expect(meta.id).toBe("keep-me");
  expect(meta.preview).toBe("data:image/png;base64,AAA");
  expect((await repository.list()).map((m) => m.id)).toEqual(["keep-me"]);
  const loaded = await repository.load("keep-me");
  expect(loaded.bytes.byteLength).toBe(bytes.byteLength);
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

it("restores a batch atomically: identical reuses, conflicts remap", async () => {
  const repository = createModelRepository(new IDBFactory());
  const seed = model("a", "A");
  const [first] = await repository.restoreMany([seed]);
  expect(first.id).toBe("a");

  // The same content again is reused, never duplicated.
  const [again] = await repository.restoreMany([seed]);
  expect(again.id).toBe("a");
  expect(await repository.list()).toHaveLength(1);

  // Different content under the same id keeps both versions, apart.
  const [remapped] = await repository.restoreMany([model("a", "A-edited")]);
  expect(remapped.id).not.toBe("a");
  const listed = await repository.list();
  expect(listed).toHaveLength(2);
  expect(listed.map((m) => m.name).sort()).toEqual(["A", "A-edited"]);
});

it("aborts the whole batch at the model cap so no prefix leaks", async () => {
  const repository = createModelRepository(new IDBFactory(), {
    maxCount: 2,
  });
  await repository.save({ name: "One", kind: "component", bytes: glb() });
  await expect(
    repository.restoreMany([model("a", "A"), model("b", "B")]),
  ).rejects.toThrow(/at most 2 models/);
  // Only the pre-existing model remains; neither new record persisted.
  const listed = await repository.list();
  expect(listed).toHaveLength(1);
  expect(listed[0].name).toBe("One");
});

it("reuses identical models when the device is already at its cap", async () => {
  const repository = createModelRepository(new IDBFactory(), {
    maxCount: 1,
  });
  const seed = model("a", "A");
  await repository.restore(seed);
  const metas = await repository.restoreMany([seed]);
  expect(metas[0].id).toBe("a");
  expect(await repository.list()).toHaveLength(1);
});

it("reuses a model whose mounts match apart from key order", async () => {
  const repository = createModelRepository(new IDBFactory());
  const mounts: NonNullable<StoredModel["mounts"]> = [
    {
      id: "bow",
      label: "Bow",
      accepts: ["camera"],
      anchor: { top: { x: 50, y: 10 }, side: { x: 90, y: 40 } },
      orientation: { top: 0, side: 0 },
      pose: { x: 0, y: 0.9, z: -2.1, rx: 0, ry: 0, rz: 0 },
    },
  ];
  await repository.restore({ ...model("a", "A"), mounts });
  // Same semantic layout, different object key order: still the same model,
  // so it is reused under "a" rather than remapped to a fresh id.
  const reordered: StoredModel = {
    ...model("a", "A"),
    mounts: mounts.map((m) => ({
      accepts: [...m.accepts],
      label: m.label,
      id: m.id,
      pose: {
        rz: m.pose.rz,
        ry: m.pose.ry,
        rx: m.pose.rx,
        z: m.pose.z,
        y: m.pose.y,
        x: m.pose.x,
      },
      orientation: { side: m.orientation.side, top: m.orientation.top },
      anchor: { side: m.anchor.side, top: m.anchor.top },
    })),
  };
  const [meta] = await repository.restoreMany([reordered]);
  expect(meta.id).toBe("a");
  expect(await repository.list()).toHaveLength(1);
});

it("validates every batch record before the first write", async () => {
  const repository = createModelRepository(new IDBFactory());
  const bad = { ...model("b", "B"), name: "" };
  await expect(repository.restoreMany([model("a", "A"), bad])).rejects.toThrow(
    /invalid model record/,
  );
  expect(await repository.list()).toEqual([]);
});

it("keeps version-1 model bytes through the version-2 gallery upgrade", async () => {
  const factory = new IDBFactory();
  // A pre-gallery device: vizio-models at version 1 with only a models store.
  const legacy = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = factory.open("vizio-models", 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore("models", { keyPath: "id" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  await new Promise<void>((resolve, reject) => {
    const tx = legacy.transaction("models", "readwrite");
    tx.objectStore("models").put({
      id: "legacy",
      name: "Legacy pod",
      kind: "vehicle",
      createdAt: "2026-09-01T00:00:00.000Z",
      sizeBytes: 8,
      bytes: new ArrayBuffer(8),
    });
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
  legacy.close();

  const repository = createModelRepository(factory);
  expect((await repository.list()).map((m) => m.id)).toEqual(["legacy"]);
  expect((await repository.load("legacy")).bytes.byteLength).toBe(8);
  // The gallery store now exists alongside the untouched model rows.
  const gallery = createAssemblyStore(factory);
  await gallery.save({
    id: "r1",
    name: "Saved pod",
    createdAt: "2026-10-10T00:00:00.000Z",
    updatedAt: "2026-10-10T00:00:00.000Z",
    items: [makeComponent("lidar", { x: 0, y: 0 })],
    connections: [],
    groups: [],
    modelIds: [],
  });
  expect((await repository.list()).map((m) => m.id)).toEqual(["legacy"]);
  expect((await gallery.list()).map((r) => r.name)).toEqual(["Saved pod"]);
});

it("stops advertising unsafe legacy previews without touching the model", async () => {
  const factory = new IDBFactory();
  const bytes = glb();
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = factory.open("vizio-models", 2);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("models", { keyPath: "id" });
      request.result.createObjectStore("assemblies", { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction("models", "readwrite");
    tx.objectStore("models").put({
      id: "unsafe",
      name: "Unsafe preview",
      kind: "component",
      createdAt: "2026-09-01T00:00:00.000Z",
      sizeBytes: bytes.byteLength,
      bytes,
      preview: "https://evil.example/spy.png",
    });
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
  db.close();

  const repository = createModelRepository(factory);
  const listed = await repository.list();
  expect(listed).toHaveLength(1);
  expect(listed[0].preview).toBeUndefined();
  const loaded = await repository.load("unsafe");
  expect(loaded.bytes.byteLength).toBe(bytes.byteLength);
  // Usable metadata keeps working: the mount layout stays editable.
  const updated = await repository.updateMounts("unsafe", []);
  expect(updated?.mounts).toEqual([]);
});

it("admits only embedded raster previews", () => {
  expect(safeModelPreview("data:image/png;base64,AAA")).toBe(
    "data:image/png;base64,AAA",
  );
  expect(safeModelPreview("data:image/jpeg;base64,AAA")).toBeDefined();
  expect(safeModelPreview("data:image/webp;base64,AAA")).toBeDefined();
  expect(safeModelPreview("https://evil.example/p.png")).toBeUndefined();
  expect(safeModelPreview("blob:https://vizio/uuid")).toBeUndefined();
  expect(
    safeModelPreview("data:image/svg+xml;base64,PHN2Zw=="),
  ).toBeUndefined();
  expect(safeModelPreview("data:image/png;base64,!!")).toBeUndefined();
  expect(safeModelPreview(undefined)).toBeUndefined();
});

it("parses bundle records through the shared validator", () => {
  const bytes = glb();
  const encoded = bytesToBase64Url(new Uint8Array(bytes));
  const base = {
    id: "x",
    name: "X",
    kind: "component" as const,
    createdAt: "2026-10-01T00:00:00.000Z",
    sizeBytes: bytes.byteLength,
    bytes: encoded,
  };
  const record = parseStoredModel(base);
  expect(record.bytes.byteLength).toBe(bytes.byteLength);
  expect(() =>
    parseStoredModel({ ...base, preview: "https://x/p.png" }),
  ).toThrow(/unsupported preview/);
  expect(() =>
    parseStoredModel({
      ...base,
      preview: "data:image/svg+xml;base64,PHN2Zw==",
    }),
  ).toThrow(/unsupported preview/);
  expect(() => parseStoredModel({ ...base, id: "" })).toThrow(
    /invalid model record/,
  );
  expect(() => parseStoredModel({ ...base, sizeBytes: 8 })).toThrow(
    /recorded size/,
  );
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
  const bytes = glb();
  const saved = await repository.save({
    name: "Pod",
    kind: "vehicle",
    bytes,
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
  expect(loaded.bytes.byteLength).toBe(bytes.byteLength);
  expect(await repository.updateMounts("ghost", mounts as never)).toBeNull();
});

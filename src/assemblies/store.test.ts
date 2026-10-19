import { expect, it } from "vitest";
import { IDBFactory, type IDBDatabase } from "fake-indexeddb";
import { ASSEMBLY_LIMIT_COUNT, createAssemblyStore } from "./store";
import { createModelRepository, type StoredModel } from "../assets/modelStore";
import { makeComponent, makeNote } from "../model/projects";
import type { AssemblyRecipe } from "./recipe";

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

function model(
  id: string,
  name: string,
  mounts?: StoredModel["mounts"],
): StoredModel {
  const bytes = glb(
    JSON.stringify({ asset: { version: "2.0" }, extras: name }),
  );
  return {
    id,
    name,
    kind: "component",
    createdAt: "2026-10-01T00:00:00.000Z",
    bytes,
    sizeBytes: bytes.byteLength,
    ...(mounts ? { mounts } : {}),
  };
}

function recipe(overrides: Partial<AssemblyRecipe> = {}): AssemblyRecipe {
  return {
    id: "a-1",
    name: "Sensor pod",
    createdAt: "2026-10-01T00:00:00.000Z",
    updatedAt: "2026-10-02T00:00:00.000Z",
    items: [makeComponent("lidar", { x: 0, y: 0 })],
    connections: [],
    groups: [],
    modelIds: [],
    ...overrides,
  };
}

function customDraft(modelId: string) {
  return {
    name: "Custom pod",
    items: [makeComponent("custom", { x: 0, y: 0 }, modelId)],
    connections: [],
    groups: [],
  };
}

/** Write a raw gallery record bypassing the store, to simulate corrupt data. */
async function putRaw(factory: IDBFactory, value: unknown) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = factory.open("vizio-models", 2);
    request.onupgradeneeded = () => {
      const result = request.result;
      if (!result.objectStoreNames.contains("models"))
        result.createObjectStore("models", { keyPath: "id" });
      if (!result.objectStoreNames.contains("assemblies"))
        result.createObjectStore("assemblies", { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction("assemblies", "readwrite");
    tx.objectStore("assemblies").put(value);
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
  db.close();
}

it("round-trips a recipe through device storage and survives reopened sessions", async () => {
  const factory = new IDBFactory();
  const first = createAssemblyStore(factory);
  const saved = recipe();
  await first.save(saved);
  expect(await first.list()).toEqual([saved]);
  expect(await first.load(saved.id)).toEqual(saved);

  // A store opened later (another session or tab) reads the same recipes.
  const reopened = createAssemblyStore(factory);
  expect(await reopened.list()).toEqual([saved]);

  await reopened.remove(saved.id);
  expect(await first.list()).toEqual([]);
  await expect(first.load(saved.id)).rejects.toThrow(/not available/);
});

it("never falls back to memory when storage is unavailable", async () => {
  const store = createAssemblyStore(undefined);
  await expect(store.list()).rejects.toThrow(/unavailable/i);
  await expect(store.save(recipe())).rejects.toThrow(/unavailable/i);
  await expect(store.rename("a-1", "x")).rejects.toThrow(/unavailable/i);
  await expect(store.remove("a-1")).rejects.toThrow(/unavailable/i);
});

it("caps how many assemblies the device keeps", async () => {
  const store = createAssemblyStore(new IDBFactory(), { maxCount: 2 });
  await store.save(recipe({ id: "a-1" }));
  await store.save(recipe({ id: "a-2" }));
  await expect(store.save(recipe({ id: "a-3" }))).rejects.toThrow(
    /at most 2 assemblies/,
  );
  // Replacing an existing recipe never counts against the cap.
  await store.save(recipe({ id: "a-2", name: "Updated" }));
  expect((await store.list()).map((r) => r.id).sort()).toEqual(["a-1", "a-2"]);
});

it("rejects records too large for device storage", async () => {
  const store = createAssemblyStore(new IDBFactory());
  const heavy = recipe({
    items: [{ ...makeNote({ x: 0, y: 0 }), text: "x".repeat(2_100_000) }],
  });
  await expect(store.save(heavy)).rejects.toThrow(/too large/i);
});

it("renames with normalization and refuses unknown ids", async () => {
  const store = createAssemblyStore(new IDBFactory());
  await store.save(recipe());
  const renamed = await store.rename("a-1", "  Roof   kit  ");
  expect(renamed.name).toBe("Roof kit");
  expect((await store.list())[0].name).toBe("Roof kit");
  await expect(store.rename("missing", "x")).rejects.toThrow(/not available/);
});

it("skips corrupt rows instead of failing the whole gallery", async () => {
  const factory = new IDBFactory();
  await putRaw(factory, { id: "junk", name: 7 });
  await putRaw(factory, { id: "junk-2", items: "not-an-array" });
  const store = createAssemblyStore(factory);
  await store.save(recipe());
  const listed = await store.list();
  expect(listed).toHaveLength(1);
  expect(listed[0].name).toBe("Sensor pod");
});

it("lists the most recently updated assembly first", async () => {
  const store = createAssemblyStore(new IDBFactory());
  await store.save(
    recipe({ id: "old", updatedAt: "2026-10-01T00:00:00.000Z" }),
  );
  await store.save(
    recipe({ id: "new", updatedAt: "2026-10-05T00:00:00.000Z" }),
  );
  expect((await store.list()).map((r) => r.id)).toEqual(["new", "old"]);
  expect(ASSEMBLY_LIMIT_COUNT).toBeGreaterThan(1);
});

it("imports a recipe with its models atomically under original ids", async () => {
  const factory = new IDBFactory();
  const store = createAssemblyStore(factory);
  const { recipe: saved, metas } = await store.importRecipe(
    customDraft("pod-1"),
    [model("pod-1", "Pod")],
  );
  expect(metas.map((m) => m.id)).toEqual(["pod-1"]);
  expect(saved.modelIds).toEqual(["pod-1"]);
  expect((await store.list()).map((r) => r.id)).toEqual([saved.id]);
  const models = createModelRepository(factory);
  expect((await models.list()).map((m) => m.id)).toEqual(["pod-1"]);
});

it("keeps both byte and mount versions of conflicting imported models under fresh ids", async () => {
  const factory = new IDBFactory();
  const store = createAssemblyStore(factory);
  const repository = createModelRepository(factory);
  await repository.restore(model("pod-1", "Original"));

  const first = await store.importRecipe(customDraft("pod-1"), [
    model("pod-1", "Variant A"),
  ]);
  const second = await store.importRecipe(customDraft("pod-1"), [
    model("pod-1", "Variant B"),
  ]);
  expect(first.recipe.modelIds[0]).not.toBe("pod-1");
  expect(second.recipe.modelIds[0]).not.toBe("pod-1");
  expect(second.recipe.modelIds[0]).not.toBe(first.recipe.modelIds[0]);
  // The device's original record was never overwritten.
  expect((await repository.load("pod-1")).name).toBe("Original");
  expect(await repository.list()).toHaveLength(3);

  // Concurrency lands the same way: both versions persist, both remapped.
  const [p, q] = await Promise.all([
    store.importRecipe(customDraft("pod-2"), [model("pod-2", "Variant X")]),
    store.importRecipe(customDraft("pod-2"), [model("pod-2", "Variant Y")]),
  ]);
  expect(p.recipe.modelIds[0]).not.toBe(q.recipe.modelIds[0]);
  expect(await repository.list()).toHaveLength(5);
  expect((await repository.load(p.recipe.modelIds[0])).name).toBe("Variant X");
  expect((await repository.load(q.recipe.modelIds[0])).name).toBe("Variant Y");
});

it("reuses an identical model instead of counting it against the cap", async () => {
  const factory = new IDBFactory();
  const store = createAssemblyStore(factory, { maxModels: 1 });
  const repository = createModelRepository(factory);
  await repository.restore(model("pod-1", "Pod"));
  const { recipe: saved } = await store.importRecipe(customDraft("pod-1"), [
    model("pod-1", "Pod"),
  ]);
  expect(saved.modelIds).toEqual(["pod-1"]);
  expect(await repository.list()).toHaveLength(1);
});

it("rolls the whole import back when the model cap is hit mid-batch", async () => {
  const factory = new IDBFactory();
  const store = createAssemblyStore(factory, { maxModels: 2 });
  const repository = createModelRepository(factory);
  await repository.save({ name: "Kept", kind: "component", bytes: glb() });
  await expect(
    store.importRecipe(customDraft("m1"), [
      model("m1", "M1"),
      model("m2", "M2"),
    ]),
  ).rejects.toThrow(/at most 2 models/);
  // Neither new model nor the recipe persisted.
  expect(await repository.list()).toHaveLength(1);
  expect(await store.list()).toEqual([]);
});

it("rolls back model writes when the gallery is full", async () => {
  const factory = new IDBFactory();
  const store = createAssemblyStore(factory, { maxCount: 1 });
  await store.save(recipe());
  await expect(
    store.importRecipe(customDraft("m1"), [model("m1", "M1")]),
  ).rejects.toThrow(/at most 1 assemblies/);
  expect(await createModelRepository(factory).list()).toEqual([]);
  expect((await store.list()).map((r) => r.name)).toEqual(["Sensor pod"]);
});

it("rejects invalid model metadata before any write", async () => {
  const factory = new IDBFactory();
  const store = createAssemblyStore(factory);
  const bad = { ...model("m2", "M2"), name: "" };
  await expect(
    store.importRecipe(customDraft("m1"), [model("m1", "M1"), bad]),
  ).rejects.toThrow(/invalid model record/);
  expect(await createModelRepository(factory).list()).toEqual([]);
  expect(await store.list()).toEqual([]);
});

it("keeps boundary ports and scoped review through a device import", async () => {
  const store = createAssemblyStore(new IDBFactory());
  const host = makeComponent("lidar", { x: 0, y: 0 });
  const { recipe: saved } = await store.importRecipe(
    {
      name: "Wired pod",
      items: [host],
      connections: [],
      groups: [],
      ports: [
        { id: "bp-1", label: "Pod power", itemId: host.id, portId: "power-in" },
      ],
      review: {
        requirements: [
          {
            id: "req-1",
            text: "Pod streams frames",
            verification: "Bench replay",
            itemIds: [host.id],
            connectionIds: [],
          },
        ],
        assumptions: [],
      },
    },
    [],
  );
  expect(saved.ports).toEqual([
    { id: "bp-1", label: "Pod power", itemId: host.id, portId: "power-in" },
  ]);
  expect(saved.review?.requirements.map((r) => r.id)).toEqual(["req-1"]);
  const listed = await store.list();
  expect(listed).toHaveLength(1);
  expect(listed[0].ports).toEqual(saved.ports);
  expect(listed[0].review).toEqual(saved.review);
});

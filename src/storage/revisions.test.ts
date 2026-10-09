import { afterEach, expect, it, vi } from "vitest";
import { IDBFactory, IDBObjectStore } from "fake-indexeddb";
import { createProject } from "../model/projects";
import { createRevisionRepository } from "./revisions";

afterEach(() => vi.restoreAllMocks());
function setup(options = {}) {
  const factory = new IDBFactory();
  return { factory, repository: createRevisionRepository(factory, options) };
}
async function rawWrite(factory: IDBFactory, value: unknown) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = factory.open("vizio-revisions", 1);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction("revisions", "readwrite");
    tx.objectStore("revisions").put(value);
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
  db.close();
}
it("persists independent snapshots and isolates projects", async () => {
  const { factory, repository } = setup();
  const a = createProject("A"),
    b = createProject("B");
  const revision = await repository.save(a, "First concept");
  a.name = "Edited";
  await repository.save(b, "Other concept");
  const reopened = createRevisionRepository(factory);
  expect((await reopened.list(a.id)).revisions.map((r) => r.label)).toEqual([
    "First concept",
  ]);
  expect((await reopened.load(a.id, revision.id)).project.name).toBe("A");
  await expect(reopened.load(b.id, revision.id)).rejects.toThrow(
    /another project|not found/i,
  );
});
it("prunes oldest snapshots per project and enforces a shared byte budget", async () => {
  const { repository } = setup({ maxPerProject: 2, maxBytes: 1500 });
  const a = createProject("A"),
    b = createProject("B");
  for (const label of ["Old", "Middle", "Newest"])
    await repository.save(a, label);
  expect((await repository.list(a.id)).revisions.map((r) => r.label)).toEqual([
    "Newest",
    "Middle",
  ]);
  await repository.save(b, "Large".repeat(20));
  const all = [
    ...(await repository.list(a.id)).revisions,
    ...(await repository.list(b.id)).revisions,
  ];
  expect(all.length).toBeLessThanOrEqual(2);
  expect(all.some((r) => r.label.startsWith("Large"))).toBe(true);
});
it("rejects an oversized snapshot before evicting existing revisions", async () => {
  const { repository } = setup({ maxBytes: 650 });
  const p = createProject("Original");
  const first = await repository.save(p, "Kept");
  await expect(
    repository.save({ ...p, name: "x".repeat(120) }, "x".repeat(120)),
  ).rejects.toThrow(/large|space|storage/i);
  expect((await repository.load(p.id, first.id)).label).toBe("Kept");
});
it("rolls back pruning when a transaction fails at commit", async () => {
  const { repository } = setup({ maxPerProject: 1 });
  const p = createProject("Original");
  const first = await repository.save(p, "Kept");
  const originalPut = IDBObjectStore.prototype.put;
  vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(function (
    this: IDBObjectStore,
    ...args
  ) {
    const request = originalPut.apply(this, args);
    request.addEventListener("success", () => this.transaction.abort());
    return request;
  });
  await expect(repository.save(p, "Failed")).rejects.toThrow();
  expect((await repository.list(p.id)).revisions.map((r) => r.id)).toEqual([
    first.id,
  ]);
});
it("reports quota failures and keeps the previous snapshot", async () => {
  const { repository } = setup({ maxPerProject: 1 });
  const p = createProject();
  const first = await repository.save(p, "Kept");
  vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(() => {
    throw new DOMException("Full", "QuotaExceededError");
  });
  await expect(repository.save(p, "Failed")).rejects.toThrow(
    /storage|save|space/i,
  );
  expect((await repository.load(p.id, first.id)).label).toBe("Kept");
});
it("validates stored data and leaves corrupt records untouched", async () => {
  const { repository, factory } = setup();
  const p = createProject();
  const revision = await repository.save(p, "Healthy");
  await rawWrite(factory, {
    ...revision,
    id: "corrupt",
    data: JSON.stringify({ ...p, schemaVersion: 999 }),
  });
  await rawWrite(factory, {
    ...revision,
    id: "mismatch",
    data: JSON.stringify({ ...p, id: "different" }),
  });
  const result = await repository.list(p.id);
  expect(result.revisions.map((r) => r.label)).toEqual(["Healthy"]);
  expect(result.unreadableCount).toBe(2);
  await expect(repository.load(p.id, "corrupt")).rejects.toThrow(
    /invalid|read/i,
  );
  expect((await repository.list(p.id)).unreadableCount).toBe(2);
});
it("serializes concurrent saves from separate repository instances without losing snapshots", async () => {
  const { factory, repository } = setup();
  const secondTab = createRevisionRepository(factory);
  const p = createProject("Shared concept");
  await Promise.all([
    repository.save(p, "Tab one"),
    secondTab.save(p, "Tab two"),
  ]);
  const labels = (await repository.list(p.id)).revisions
    .map((r) => r.label)
    .sort();
  expect(labels).toEqual(["Tab one", "Tab two"]);
});

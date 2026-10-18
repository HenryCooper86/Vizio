import { it, expect, describe, beforeEach } from "vitest";
import { IDBFactory } from "fake-indexeddb";
import { createDraftRepository, type DraftRepository } from "./drafts";

describe("draft storage", () => {
  let factory: IDBFactory, drafts: DraftRepository, store: DraftRepository;
  beforeEach(() => {
    factory = new IDBFactory();
    drafts = createDraftRepository(factory);
    // A second instance over the same database behaves like another tab.
    store = createDraftRepository(factory);
  });

  it("saves and reloads a draft per project, record, and field", async () => {
    await expect(
      drafts.write({
        projectId: "p1",
        recordId: "r1",
        field: "text",
        content: "half-written requirement",
        base: "",
      }),
    ).resolves.toBe("stored");
    expect((await store.read("p1", "r1", "text"))?.content).toBe(
      "half-written requirement",
    );
    // The same record and field under another project stays private.
    expect(await store.read("p2", "r1", "text")).toBeNull();
    // Other fields of the same record stay private.
    expect(await store.read("p1", "r1", "evidence")).toBeNull();
  });

  it("updates one draft per key instead of duplicating", async () => {
    await drafts.write({
      projectId: "p",
      recordId: "r",
      field: "f",
      content: "first",
      base: "",
    });
    await drafts.write({
      projectId: "p",
      recordId: "r",
      field: "f",
      content: "second",
      base: "first",
    });
    const draft = await store.read("p", "r", "f");
    expect(draft?.content).toBe("second");
    expect(draft?.base).toBe("first");
    expect(Number.isFinite(Date.parse(draft?.savedAt ?? ""))).toBe(true);
  });

  it("drops drafts that match their base instead of storing noise", async () => {
    await expect(
      drafts.write({
        projectId: "p",
        recordId: "r",
        field: "f",
        content: "committed text",
        base: "committed text",
      }),
    ).resolves.toBe("removed");
    expect(await store.read("p", "r", "f")).toBeNull();
  });

  it("skips oversized drafts rather than truncating them", async () => {
    const huge = "x".repeat(32 * 1024 + 1);
    await expect(
      drafts.write({
        projectId: "p",
        recordId: "r",
        field: "f",
        content: huge,
        base: "",
      }),
    ).resolves.toBe("over-cap");
    expect(await store.read("p", "r", "f")).toBeNull();
  });

  it("bounds stored drafts by evicting the oldest first", async () => {
    const bounded = createDraftRepository(factory, {
      maxEntries: 2,
      maxBytes: 512 * 1024,
    });
    const write = (recordId: string, content: string) =>
      bounded.write({
        projectId: "p",
        recordId,
        field: "f",
        content,
        base: "",
      });
    await write("oldest", "one");
    await write("middle", "two");
    await write("newest", "three");
    expect(await bounded.read("p", "oldest", "f")).toBeNull();
    expect((await bounded.read("p", "middle", "f"))?.content).toBe("two");
    expect((await bounded.read("p", "newest", "f"))?.content).toBe("three");
  });

  it("bounds stored drafts by total size", async () => {
    const bounded = createDraftRepository(factory, {
      maxEntries: 100,
      maxBytes: 10,
    });
    await bounded.write({
      projectId: "p",
      recordId: "a",
      field: "f",
      content: "0123456789",
      base: "",
    });
    await bounded.write({
      projectId: "p",
      recordId: "b",
      field: "f",
      content: "9876543210",
      base: "",
    });
    // The newest draft survives; the oldest is evicted to fit the budget.
    expect(await bounded.read("p", "a", "f")).toBeNull();
    expect((await bounded.read("p", "b", "f"))?.content).toBe("9876543210");
  });

  it("removes every draft of a record, and of a project", async () => {
    for (const [recordId, field] of [
      ["r1", "text"],
      ["r1", "verification"],
      ["r2", "text"],
    ] as const)
      await drafts.write({
        projectId: "p1",
        recordId,
        field,
        content: `draft ${recordId}/${field}`,
        base: "",
      });
    await drafts.write({
      projectId: "p2",
      recordId: "r1",
      field: "text",
      content: "other project",
      base: "",
    });
    await drafts.removeRecord("p1", "r1");
    expect(await store.read("p1", "r1", "text")).toBeNull();
    expect(await store.read("p1", "r1", "verification")).toBeNull();
    expect((await store.read("p1", "r2", "text"))?.content).toBe(
      "draft r2/text",
    );
    expect((await store.read("p2", "r1", "text"))?.content).toBe(
      "other project",
    );
    await drafts.removeProject("p1");
    expect(await store.read("p1", "r2", "text")).toBeNull();
    expect((await store.read("p2", "r1", "text"))?.content).toBe(
      "other project",
    );
  });
});

it("reports unavailable draft storage without throwing", async () => {
  const drafts = createDraftRepository(undefined);
  await expect(drafts.read("p", "r", "f")).rejects.toThrow(/IndexedDB/i);
});

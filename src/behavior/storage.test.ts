import { it, expect, vi, beforeEach, afterEach } from "vitest";
import { IDBFactory, IDBKeyRange, IDBObjectStore } from "fake-indexeddb";
import { createBehaviorModel } from "./model";
import { createBehaviorSimulation } from "./engine";
import type { BehaviorRun } from "./types";
import {
  BEHAVIOR_RUN_DATABASE,
  BEHAVIOR_RUN_DATABASE_VERSION,
  RUN_STORAGE_CAPS,
  BehaviorRunInvalid,
  BehaviorRunTooLarge,
  BehaviorStorageUnavailable,
  behaviorRunKey,
  browserBehaviorRunRepository,
  createBehaviorRunRepository,
} from "./storage";
import { openDatabase, runTransaction } from "../storage/idb";

/** jsdom ships no IndexedDB classes at all; fake-indexeddb provides the
 * implementations the repository addresses through the injected factory. */
vi.stubGlobal("IDBKeyRange", IDBKeyRange);

let factory: IDBFactory;
beforeEach(() => {
  factory = new IDBFactory();
});
afterEach(() => {
  vi.restoreAllMocks();
});

/** Genuine engine output: a real fixed-step simulation of the response
 * example, so every accepted fixture is a run the solver actually produced. */
function completedRun(
  model = createBehaviorModel("response"),
  scenarioId?: string,
): BehaviorRun {
  const simulation = createBehaviorSimulation(model, scenarioId);
  simulation.step(100000);
  if (!simulation.completed) throw Error("fixture simulation did not finish");
  return simulation.result();
}

/** Engine results are deep-frozen; tests derive unfrozen variants the way a
 * tampered or bit-rotten snapshot would differ from the genuine article. */
function edited(run: BehaviorRun, over: Partial<BehaviorRun>): BehaviorRun {
  return { ...structuredClone(run), ...over };
}

const stamped = (run: BehaviorRun, seconds: number): BehaviorRun =>
  edited(run, {
    createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0, seconds)).toISOString(),
  });

/** A genuinely heavy run: every block watched over a 40-second grid, so the
 * serialized record is a few hundred kilobytes of real samples. */
function heavyRun(): BehaviorRun {
  const model = createBehaviorModel("response");
  model.stopTime = 39.99;
  model.blocks.forEach((block) => {
    block.watch = true;
  });
  return completedRun(model);
}

/** Corrupt or synthesized records written the way bit rot would leave them:
 * straight into the store, bypassing the repository. */
async function writeRawRecord(
  factory: IDBFactory,
  projectId: string,
  record: { runId: string; createdAt: string; data: string },
  metaBytes: number | null,
) {
  const key = behaviorRunKey(projectId, record.runId);
  const db = await openDatabase(
    factory,
    BEHAVIOR_RUN_DATABASE,
    BEHAVIOR_RUN_DATABASE_VERSION,
    (db) => {
      if (!db.objectStoreNames.contains("runs"))
        db.createObjectStore("runs", { keyPath: "key" });
      if (!db.objectStoreNames.contains("meta"))
        db.createObjectStore("meta", { keyPath: "key" });
    },
  );
  try {
    await runTransaction<void>(
      db,
      ["runs", "meta"],
      "readwrite",
      (stores, settle) => {
        stores.runs.put({
          key,
          projectId,
          runId: record.runId,
          createdAt: record.createdAt,
          bytes: 0,
          data: record.data,
        });
        if (metaBytes !== null)
          stores.meta.put({
            key,
            projectId,
            runId: record.runId,
            modelId: "any",
            createdAt: record.createdAt,
            bytes: metaBytes,
          });
        settle(undefined);
      },
    );
  } finally {
    db.close();
  }
}

it("saves genuine runs that survive repository recreation, newest first", async () => {
  const repository = createBehaviorRunRepository(factory);
  const first = stamped(completedRun(), 1),
    second = stamped(completedRun(), 2),
    third = stamped(completedRun(), 3);
  await repository.save("project", first);
  await repository.save("project", second);
  await repository.save("project", third);
  const reopened = createBehaviorRunRepository(factory);
  const listing = await reopened.list("project");
  expect(listing.unreadableCount).toBe(0);
  expect(listing.runs.map((run) => run.id)).toEqual([
    third.id,
    second.id,
    first.id,
  ]);
  expect(listing.runs[2]).toEqual(first);
});

it("saves a genuine run with a genuinely failed check as negative evidence", async () => {
  const repository = createBehaviorRunRepository(factory);
  const model = createBehaviorModel("response");
  const assertion = model.scenarios[0]!.assertions[0]!;
  model.scenarios[0]!.assertions[0] = {
    ...assertion,
    min: 1.5,
    max: 2,
  };
  const failed = completedRun(model, model.scenarios[0]!.id);
  expect(failed.completed).toBe(true);
  expect(failed.assertions[0]!.status).toBe("failed");
  await repository.save("project", failed);
  expect((await repository.list("project")).runs).toEqual([failed]);
});

it("saves a genuine partial run that does not claim completion", async () => {
  const repository = createBehaviorRunRepository(factory);
  const model = createBehaviorModel("response");
  const simulation = createBehaviorSimulation(model, model.scenarios[0]!.id);
  simulation.step(50);
  const partial = simulation.result();
  expect(partial.completed).toBe(false);
  await repository.save("project", partial);
  const listing = await repository.list("project");
  expect(listing.runs).toEqual([partial]);
  expect(listing.unreadableCount).toBe(0);
});

it("keeps NUL-bearing project and run identifiers from colliding", async () => {
  const repository = createBehaviorRunRepository(factory);
  const hostile = edited(completedRun(), { id: "c" });
  await repository.save("a\u0000b", hostile);
  const colliding = edited(completedRun(), { id: "b\u0000c" });
  await repository.save("a", colliding);
  expect((await repository.list("a\u0000b")).runs.map((r) => r.id)).toEqual([
    "c",
  ]);
  expect((await repository.list("a")).runs.map((r) => r.id)).toEqual([
    "b\u0000c",
  ]);
  await repository.removeProject("a");
  expect((await repository.list("a")).runs).toEqual([]);
  expect((await repository.list("a\u0000b")).runs.map((r) => r.id)).toEqual([
    "c",
  ]);
});

it("isolates projects, including the same run id under two projects", async () => {
  const repository = createBehaviorRunRepository(factory);
  const run = completedRun();
  const other = completedRun();
  await repository.save("project-a", run);
  await repository.save("project-b", run);
  await repository.save("project-b", other);
  await repository.remove("project-a", run.id);
  expect((await repository.list("project-a")).runs).toEqual([]);
  const remaining = await repository.list("project-b");
  expect(new Set(remaining.runs.map((run) => run.id))).toEqual(
    new Set([other.id, run.id]),
  );
});

it("removes a whole project without touching other projects", async () => {
  const repository = createBehaviorRunRepository(factory);
  await repository.save("project-a", completedRun());
  await repository.save("project-a", completedRun());
  const kept = completedRun();
  await repository.save("project-b", kept);
  await repository.removeProject("project-a");
  expect((await repository.list("project-a")).runs).toEqual([]);
  expect((await repository.list("project-b")).runs).toEqual([kept]);
});

it("lists a project-wide archive that outlives its models", async () => {
  const repository = createBehaviorRunRepository(factory);
  const first = createBehaviorModel("response");
  const second = createBehaviorModel("pi");
  await repository.save("project", completedRun(first));
  await repository.save("project", completedRun(second));
  await repository.save("project", completedRun(first));
  const ofModel = await repository.list("project", first.id);
  expect(ofModel.runs.map((run) => run.modelId)).toEqual([first.id, first.id]);
  const archive = await repository.list("project");
  expect(archive.runs).toHaveLength(3);
});

it("evicts the oldest runs of a project at its cap", async () => {
  const repository = createBehaviorRunRepository(factory, {
    perProject: 2,
    global: 100,
    totalBytes: RUN_STORAGE_CAPS.totalBytes,
  });
  const oldest = stamped(completedRun(), 1),
    middle = stamped(completedRun(), 2),
    newest = stamped(completedRun(), 3);
  await repository.save("project", oldest);
  await repository.save("project", middle);
  await repository.save("project", newest);
  const listing = await repository.list("project");
  expect(listing.runs.map((run) => run.id)).toEqual([newest.id, middle.id]);
});

it("enforces the global cap across projects", async () => {
  const repository = createBehaviorRunRepository(factory, {
    perProject: 5,
    global: 3,
    totalBytes: RUN_STORAGE_CAPS.totalBytes,
  });
  const a1 = stamped(completedRun(), 1),
    a2 = stamped(completedRun(), 2),
    b3 = stamped(completedRun(), 3),
    b4 = stamped(completedRun(), 4);
  await repository.save("project-a", a1);
  await repository.save("project-a", a2);
  await repository.save("project-b", b3);
  await repository.save("project-b", b4);
  expect((await repository.list("project-a")).runs.map((r) => r.id)).toEqual([
    a2.id,
  ]);
  expect((await repository.list("project-b")).runs.map((r) => r.id)).toEqual([
    b4.id,
    b3.id,
  ]);
});

it("evicts by the byte budget using each record's accounting", async () => {
  const repository = createBehaviorRunRepository(factory);
  // A big genuine run, then a compact twin whose declared accounting leaves
  // room for it and one small run, but not for both the big run and the
  // new save.
  const big = stamped(heavyRun(), 1);
  await repository.save("project", big);
  const declared = stamped(completedRun(), 2);
  await writeRawRecord(
    factory,
    "project",
    {
      runId: declared.id,
      createdAt: declared.createdAt,
      data: JSON.stringify(declared),
    },
    RUN_STORAGE_CAPS.totalBytes - 120_000,
  );
  const fresh = stamped(completedRun(), 3);
  await repository.save("project", fresh);
  const ids = (await repository.list("project")).runs.map((run) => run.id);
  expect(ids).toContain(declared.id);
  expect(ids).toContain(fresh.id);
  expect(ids).not.toContain(big.id);
});

it("evicts unaccountable records before readable ones under pressure", async () => {
  const repository = createBehaviorRunRepository(factory);
  const readable = stamped(completedRun(), 1);
  await repository.save("project", readable);
  // Genuine data, but its meta twin never existed, so its bytes cannot be
  // accounted for.
  const unaccountable = stamped(completedRun(), 2);
  await writeRawRecord(
    factory,
    "project",
    {
      runId: unaccountable.id,
      createdAt: unaccountable.createdAt,
      data: JSON.stringify(unaccountable),
    },
    null,
  );
  expect((await repository.list("project")).runs.map((r) => r.id)).toContain(
    unaccountable.id,
  );
  const fresh = stamped(completedRun(), 3);
  await repository.save("project", fresh);
  const ids = (await repository.list("project")).runs.map((run) => run.id);
  expect(ids).toEqual([fresh.id, readable.id]);
});

it("rejects a single record over the byte budget without evicting anything", async () => {
  const repository = createBehaviorRunRepository(factory);
  const kept = completedRun();
  await repository.save("project", kept);
  const cramped = createBehaviorRunRepository(factory, {
    perProject: 20,
    global: 100,
    totalBytes: 1,
  });
  await expect(cramped.save("project", heavyRun())).rejects.toBeInstanceOf(
    BehaviorRunTooLarge,
  );
  const listing = await repository.list("project");
  expect(listing.runs.map((run) => run.id)).toEqual([kept.id]);
  expect(listing.unreadableCount).toBe(0);
});

it("counts corrupt records without hiding or deleting readable runs", async () => {
  const repository = createBehaviorRunRepository(factory);
  const readable = completedRun();
  await repository.save("project", readable);
  await writeRawRecord(
    factory,
    "project",
    {
      runId: "rotten",
      createdAt: "2026-01-01T00:00:00.000Z",
      data: "{not json",
    },
    0,
  );
  const mismatched = completedRun();
  await writeRawRecord(
    factory,
    "project",
    {
      runId: "wrong-id",
      createdAt: mismatched.createdAt,
      data: JSON.stringify(mismatched),
    },
    0,
  );
  const listing = await repository.list("project");
  expect(listing.runs.map((run) => run.id)).toEqual([readable.id]);
  expect(listing.unreadableCount).toBe(2);
  // The archive still accepts saves; corruption does not poison it.
  const after = completedRun();
  await repository.save("project", after);
  const healed = await repository.list("project");
  expect(healed.runs.map((run) => run.id)).toEqual([after.id, readable.id]);
  expect(healed.unreadableCount).toBe(2);
});

it("refuses truncated snapshots that keep claiming completion", async () => {
  const repository = createBehaviorRunRepository(factory);
  const model = createBehaviorModel("response");
  const genuine = completedRun(model, model.scenarios[0]!.id);
  const truncate = (run: BehaviorRun): Partial<BehaviorRun> => ({
    times: run.times.slice(0, 101),
    signals: run.signals.map((signal) => ({
      ...signal,
      values: signal.values.slice(0, 101),
    })),
  });
  const falseCompletion = edited(genuine, {
    id: "false-completion",
    ...truncate(genuine),
  });
  await expect(
    repository.save("project", falseCompletion),
  ).rejects.toBeInstanceOf(BehaviorRunInvalid);
  const timesOneSample = edited(genuine, {
    id: "one-sample",
    times: genuine.times.slice(0, 1),
    signals: genuine.signals.map((signal) => ({
      ...signal,
      values: signal.values.slice(0, 1),
    })),
  });
  await expect(
    repository.save("project", timesOneSample),
  ).rejects.toBeInstanceOf(BehaviorRunInvalid);
  // Written the way corruption would, the same bytes are counted unreadable
  // while the readable history stays untouched.
  await writeRawRecord(
    factory,
    "project",
    {
      runId: falseCompletion.id,
      createdAt: falseCompletion.createdAt,
      data: JSON.stringify(falseCompletion),
    },
    0,
  );
  const listing = await repository.list("project");
  expect(listing.runs).toEqual([]);
  expect(listing.unreadableCount).toBe(1);
});

it("refuses passed checks that outrun their recorded samples", async () => {
  const repository = createBehaviorRunRepository(factory);
  const model = createBehaviorModel("response");
  const genuine = completedRun(model, model.scenarios[0]!.id);
  const falsePass = edited(genuine, {
    id: "false-pass",
    completed: false,
    times: genuine.times.slice(0, 101),
    signals: genuine.signals.map((signal) => ({
      ...signal,
      values: signal.values.slice(0, 101),
    })),
    assertions: genuine.assertions.map((result) => ({
      ...result,
      status: "passed" as const,
    })),
  });
  await expect(repository.save("project", falsePass)).rejects.toBeInstanceOf(
    BehaviorRunInvalid,
  );
  expect((await repository.list("project")).runs).toEqual([]);
});

it("refuses snapshots misattributed to other models or scenarios", async () => {
  const repository = createBehaviorRunRepository(factory);
  const model = createBehaviorModel("response");
  const genuine = completedRun(model, model.scenarios[0]!.id);
  const baseline = completedRun(model);
  const attempts: BehaviorRun[] = [
    edited(genuine, { id: "a", modelId: "another-model" }),
    edited(genuine, { id: "b", scenarioId: "ghost-scenario" }),
    edited(genuine, { id: "c", scenarioName: "Not this name" }),
    edited(genuine, { id: "d", solver: "euler" as const }),
    edited(genuine, {
      id: "e",
      assertions: genuine.assertions.map((result) => ({
        ...result,
        id: "ghost-check",
      })),
    }),
    edited(baseline, { id: "f", assertions: [...genuine.assertions] }),
    edited(genuine, {
      id: "g",
      signals: genuine.signals.map((signal) => ({
        ...signal,
        blockId: "ghost-block",
      })),
    }),
  ];
  for (const attempt of attempts)
    await expect(repository.save("project", attempt)).rejects.toBeInstanceOf(
      BehaviorRunInvalid,
    );
  const listing = await repository.list("project");
  expect(listing.runs).toEqual([]);
  expect(listing.unreadableCount).toBe(0);
});

it("refuses malformed signal tables outright", async () => {
  const repository = createBehaviorRunRepository(factory);
  const genuine = completedRun();
  const ragged = edited(genuine, {
    id: "ragged",
    signals: genuine.signals.map((signal, i) =>
      i === 0
        ? {
            ...signal,
            values: signal.values.slice(0, signal.values.length - 1),
          }
        : signal,
    ),
  });
  await expect(repository.save("project", ragged)).rejects.toBeInstanceOf(
    BehaviorRunInvalid,
  );
  const nineSignals = edited(genuine, {
    id: "nine",
    signals: Array.from({ length: 9 }, (_, i) => ({
      blockId: genuine.signals[0]!.blockId,
      name: `Signal ${i}`,
      values: genuine.signals[0]!.values,
    })),
  });
  await expect(repository.save("project", nineSignals)).rejects.toBeInstanceOf(
    BehaviorRunInvalid,
  );
  expect((await repository.list("project")).runs).toEqual([]);
});

it("rolls back eviction when persisting the new record fails", async () => {
  const repository = createBehaviorRunRepository(factory, {
    perProject: 2,
    global: 100,
    totalBytes: RUN_STORAGE_CAPS.totalBytes,
  });
  const oldest = stamped(completedRun(), 1),
    newest = stamped(completedRun(), 2);
  await repository.save("project", oldest);
  await repository.save("project", newest);
  const doomed = stamped(completedRun(), 3);
  const realPut = IDBObjectStore.prototype.put;
  vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(function (
    this: IDBObjectStore,
    value: unknown,
    key?: IDBValidKey,
  ) {
    if (
      value !== null &&
      typeof value === "object" &&
      "runId" in value &&
      value.runId === doomed.id
    )
      throw Error("injected write failure");
    return realPut.call(this, value, key);
  });
  await expect(repository.save("project", doomed)).rejects.toThrow(
    "injected write failure",
  );
  const listing = await repository.list("project");
  expect(listing.runs.map((run) => run.id).sort()).toEqual(
    [oldest.id, newest.id].sort(),
  );
  expect(listing.unreadableCount).toBe(0);
});

it("fails explicitly when native storage is unavailable, with no fallback", async () => {
  const repository = createBehaviorRunRepository(undefined);
  await expect(repository.list("project")).rejects.toBeInstanceOf(
    BehaviorStorageUnavailable,
  );
  await expect(
    repository.save("project", completedRun()),
  ).rejects.toBeInstanceOf(BehaviorStorageUnavailable);
  await expect(repository.remove("project", "run")).rejects.toBeInstanceOf(
    BehaviorStorageUnavailable,
  );
  // jsdom has no native indexedDB, so the browser factory reports the same
  // explicit failure instead of pretending to save.
  await expect(
    browserBehaviorRunRepository().list("project"),
  ).rejects.toBeInstanceOf(BehaviorStorageUnavailable);
});

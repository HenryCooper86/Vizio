import { z } from "zod";
import { openDatabase, runTransaction } from "../storage/idb";
import { BEHAVIOR_LIMITS, behaviorModelSchema } from "./model";
import { sameSimulationTime } from "./time";
import { assessBehaviorAssertion } from "./assertions";
import { behaviorFingerprint, validateBehaviorModel } from "./engine";
import type { BehaviorRun } from "./types";

/**
 * Saved behavior runs live in their own native IndexedDB database, entirely
 * separate from concept documents: sampled signals never enter project
 * autosaves. Identity is the native composite key [projectId, runId], so
 * runs cannot leak across concepts even when identifiers themselves contain
 * separator-like characters, and one run id in two projects is two records.
 * Every operation opens, uses, and closes its own connection, so saved runs
 * survive recreation of the repository object, the dialog, or the tab.
 */
export const BEHAVIOR_RUN_DATABASE = "vizio-behavior-runs";
export const BEHAVIOR_RUN_DATABASE_VERSION = 1;
const RUNS = "runs";
const META = "meta";
const encoder = new TextEncoder();

/** Hard caps for the run archive: 20 runs per project, 100 across all
 * projects, 12 MiB of UTF-8 storage in total. A single record that cannot
 * fit inside the total budget is rejected explicitly — never truncated,
 * never silently dropped, and never answered with a pretend in-memory
 * fallback. Assertion outcomes do not affect savability: a completed run
 * with failed assertions is valid negative evidence; only claims the
 * retained samples cannot support are refused. */
export const RUN_STORAGE_CAPS = {
  perProject: 20,
  global: 100,
  totalBytes: 12 * 1024 * 1024,
} as const;
export type RunStorageCaps = {
  perProject: number;
  global: number;
  totalBytes: number;
};

/** Native storage is unavailable; every operation fails explicitly. There is
 * deliberately no in-memory repository that could pretend a run was saved. */
export class BehaviorStorageUnavailable extends Error {}
/** The value passed to save() (or offered for export) is not a bounded,
 * internally consistent behavior run. */
export class BehaviorRunInvalid extends Error {}
/** One serialized record alone exceeds the total byte budget; nothing was
 * evicted and nothing was written. */
export class BehaviorRunTooLarge extends Error {}

const identifier = z.string().min(1).max(100);
const message = z.string().max(2000);
const samples = z
  .array(z.number().finite())
  .min(1)
  .max(BEHAVIOR_LIMITS.samples);

/** Validation gate for every run that is stored or read back: only bounded,
 * rectangular snapshots enter or leave the archive. */
export const behaviorRunSchema = z
  .strictObject({
    id: identifier,
    modelId: identifier,
    modelName: z.string().min(1).max(80),
    scenarioId: identifier.optional(),
    scenarioName: z.string().max(80),
    createdAt: z.string().datetime(),
    fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
    model: behaviorModelSchema,
    requirements: z
      .array(
        z.strictObject({
          id: identifier,
          text: z.string().max(1000),
          verification: z.string().max(2000),
        }),
      )
      .max(100),
    solver: z.enum(["euler", "rk4"]),
    stepSize: z.number().min(0.0001).max(10),
    stopTime: z.number().min(0.0001).max(3600),
    times: samples,
    signals: z
      .array(
        z.strictObject({
          blockId: identifier,
          name: z.string().min(1).max(80),
          unit: z.string().max(24).optional(),
          values: samples,
        }),
      )
      .max(BEHAVIOR_LIMITS.signals),
    assertions: z
      .array(
        z.strictObject({
          id: identifier,
          name: z.string().min(1).max(160),
          requirementId: identifier.optional(),
          status: z.enum(["passed", "failed", "incomplete", "unassessed"]),
          message,
          firstFailureTime: z.number().finite().optional(),
          observedMin: z.number().finite().optional(),
          observedMax: z.number().finite().optional(),
        }),
      )
      .max(BEHAVIOR_LIMITS.scenarios * BEHAVIOR_LIMITS.assertions),
    completed: z.boolean(),
    error: message.optional(),
  })
  .refine(
    (run) =>
      run.signals.every((signal) => signal.values.length === run.times.length),
    "Every logged signal must be rectangular with the run's time base",
  );

/** Validate internal model, time-grid and verdict consistency without replaying the solver.
 * This is an integrity check, not authentication or hardware certification. */
export function behaviorRunInvariants(run: BehaviorRun): string[] {
  const issues: string[] = [];
  if (run.modelId !== run.model.id || run.modelName !== run.model.name)
    issues.push("run does not belong to the model embedded in it");
  if (
    run.solver !== run.model.solver ||
    run.stepSize !== run.model.stepSize ||
    run.stopTime !== run.model.stopTime
  )
    issues.push("run solver settings do not match the embedded model");
  if (validateBehaviorModel(run.model, run.scenarioId).length)
    issues.push("the embedded model cannot execute the selected scenario");
  if (run.fingerprint !== behaviorFingerprint(run.model, run.requirements))
    issues.push(
      "run fingerprint does not match its model and requirement snapshots",
    );
  const steps = Math.round(run.stopTime / run.stepSize);
  if (
    !Number.isFinite(steps) ||
    steps < 1 ||
    !sameSimulationTime(steps * run.stepSize, run.stopTime)
  )
    issues.push("stop time is not a whole number of steps");
  else {
    if (
      run.times.length > steps + 1 ||
      run.times.some(
        (time, index) => !sameSimulationTime(time, index * run.stepSize),
      )
    )
      issues.push("samples do not follow the model's fixed time grid");
    if (
      run.completed &&
      (run.error !== undefined || run.times.length !== steps + 1)
    )
      issues.push(
        "completed run does not cover its whole time grid without error",
      );
  }
  const scenario =
    run.scenarioId === undefined
      ? undefined
      : run.model.scenarios.find((entry) => entry.id === run.scenarioId);
  if (run.scenarioId !== undefined && !scenario)
    issues.push("run scenario does not exist in the embedded model");
  if (run.scenarioName !== (scenario?.name ?? "Baseline"))
    issues.push("run scenario name does not match the embedded scenario");
  const declared = scenario?.assertions ?? [];
  const expectedSignals = new Set(
    run.model.blocks
      .filter((block) => block.kind === "scope" || block.watch)
      .map((block) => block.id),
  );
  for (const check of declared)
    if (check.blockId) expectedSignals.add(check.blockId);
  const signals = new Map(
    run.signals.map((signal) => [signal.blockId, signal]),
  );
  if (
    signals.size !== run.signals.length ||
    signals.size !== expectedSignals.size ||
    [...expectedSignals].some((id) => !signals.has(id))
  )
    issues.push(
      "logged signals do not match the selected model outputs and checks",
    );
  for (const signal of run.signals) {
    const block = run.model.blocks.find((entry) => entry.id === signal.blockId);
    if (
      !block ||
      signal.name !== block.name ||
      (signal.unit ?? "") !== (block.unit ?? "")
    )
      issues.push("logged signals must identify blocks of the embedded model");
  }
  const results = new Map(run.assertions.map((result) => [result.id, result]));
  if (
    results.size !== run.assertions.length ||
    results.size !== declared.length ||
    declared.some((check) => !results.has(check.id))
  )
    issues.push(
      "assertion results do not match the selected scenario's declared checks",
    );
  for (const check of declared) {
    const result = results.get(check.id);
    if (!result) continue;
    const expected = assessBehaviorAssertion(
      check,
      run.times,
      check.blockId ? signals.get(check.blockId)?.values : undefined,
      run.stepSize,
    );
    if (
      result.name !== check.name ||
      result.requirementId !== check.requirementId ||
      result.status !== expected.status ||
      result.observedMin !== expected.observedMin ||
      result.observedMax !== expected.observedMax ||
      (result.firstFailureTime === undefined) !==
        (expected.firstFailureTime === undefined) ||
      (result.firstFailureTime !== undefined &&
        expected.firstFailureTime !== undefined &&
        !sameSimulationTime(result.firstFailureTime, expected.firstFailureTime))
    )
      issues.push(
        "assertion outcome is not supported by its recorded signal window",
      );
  }
  return issues;
}

/** Full persisted run; `data` is the serialized BehaviorRun, `key` the
 * native [projectId, runId] composite, and `bytes` the authoritative UTF-8
 * accounting used for the total budget. */
type RunRecord = {
  key: [string, string];
  projectId: string;
  runId: string;
  createdAt: string;
  bytes: number;
  data: string;
};
/** Compact accounting twin of every run record, written in the same
 * transaction, so eviction never has to load megabytes of sample data. */
type RunMeta = {
  key: [string, string];
  projectId: string;
  runId: string;
  modelId: string;
  createdAt: string;
  bytes: number;
};
type Accounted = {
  key: [string, string];
  createdAt: string;
  bytes: number;
};

/** Composite archive identity as one native IndexedDB array key: project and
 * run identifiers can never collide or prefix each other, whatever
 * characters they contain. */
export const behaviorRunKey = (
  projectId: string,
  runId: string,
): [string, string] => [projectId, runId];

/** Exactly the keys of one project: [projectId] < [projectId, runId] <
 * [projectId, []] in IndexedDB's ordering (arrays sort above strings). */
const projectRange = (projectId: string) =>
  IDBKeyRange.bound([projectId], [projectId, []], false, false);

/** Storage actually consumed by one run: the serialized record plus its own
 * meta twin, keys included. */
function measureRecord(
  record: Omit<RunRecord, "bytes">,
  meta: Omit<RunMeta, "bytes">,
): number {
  return (
    encoder.encode(JSON.stringify({ ...record, bytes: 0 })).length +
    encoder.encode(JSON.stringify({ ...meta, bytes: 0 })).length +
    16
  );
}

export type BehaviorRunListing = {
  runs: BehaviorRun[];
  unreadableCount: number;
};

/** Structural shape, key identity and internal invariants together decide
 * whether stored bytes are a readable run. */
function readableRun(record: RunRecord, projectId: string): BehaviorRun {
  const run = behaviorRunSchema.parse(JSON.parse(record.data));
  if (
    record.key[0] !== projectId ||
    record.key[1] !== run.id ||
    record.projectId !== projectId ||
    record.runId !== run.id
  )
    throw Error("Record identity does not match its key");
  const issues = behaviorRunInvariants(run);
  if (issues.length) throw Error(issues[0]!);
  return run;
}

export interface BehaviorRunRepository {
  /** Readable runs of one project, newest first, optionally narrowed to one
   * model so the archive stays inspectable after that model was deleted.
   * Records that fail validation are counted — never returned, never
   * repaired and never deleted by a read; because a corrupt record's model
   * cannot be read, the count always covers the whole project. */
  list(projectId: string, modelId?: string): Promise<BehaviorRunListing>;
  /** Persist one validated, internally consistent run, evicting the oldest
   * records only inside the same transaction as the valid new write. */
  save(projectId: string, run: BehaviorRun): Promise<void>;
  remove(projectId: string, runId: string): Promise<void>;
  /** Explicit whole-project cleanup, used when a concept is deleted; it
   * touches exactly this project's keys and nobody else's. */
  removeProject(projectId: string): Promise<void>;
}

export function createBehaviorRunRepository(
  factory: IDBFactory | undefined,
  caps: RunStorageCaps = RUN_STORAGE_CAPS,
): BehaviorRunRepository {
  const open = () =>
    openDatabase(
      factory,
      BEHAVIOR_RUN_DATABASE,
      BEHAVIOR_RUN_DATABASE_VERSION,
      (db) => {
        if (!db.objectStoreNames.contains(RUNS))
          db.createObjectStore(RUNS, { keyPath: "key" });
        if (!db.objectStoreNames.contains(META))
          db.createObjectStore(META, { keyPath: "key" });
      },
    );
  const unavailable = (): never => {
    throw new BehaviorStorageUnavailable(
      "This browser has no IndexedDB storage available for saved behavior runs.",
    );
  };

  return {
    async list(projectId, modelId) {
      if (!factory) unavailable();
      const db = await open();
      try {
        return await runTransaction<BehaviorRunListing>(
          db,
          [RUNS],
          "readonly",
          (stores, settle) => {
            const request = stores[RUNS].getAll(projectRange(projectId));
            request.onsuccess = () => {
              const runs: BehaviorRun[] = [];
              let unreadableCount = 0;
              for (const record of request.result as RunRecord[]) {
                try {
                  runs.push(readableRun(record, projectId));
                } catch {
                  // Counted and skipped: unreadable bytes stay untouched so
                  // they cannot poison the readable history.
                  unreadableCount++;
                }
              }
              runs.sort(
                (a, b) =>
                  b.createdAt.localeCompare(a.createdAt) ||
                  a.id.localeCompare(b.id),
              );
              settle({
                runs: modelId
                  ? runs.filter((run) => run.modelId === modelId)
                  : runs,
                unreadableCount,
              });
            };
          },
        );
      } finally {
        db.close();
      }
    },

    async save(projectId, run) {
      if (!factory) unavailable();
      const parsed = behaviorRunSchema.safeParse(run);
      if (!parsed.success)
        throw new BehaviorRunInvalid(
          `Refusing to save an invalid behavior run: ${
            parsed.error.issues[0]?.message ??
            "the run does not match the saved-run schema"
          }`,
        );
      const issues = behaviorRunInvariants(parsed.data);
      if (issues.length)
        throw new BehaviorRunInvalid(
          `Refusing to save an inconsistent behavior run: ${issues[0]}`,
        );
      const data = JSON.stringify(parsed.data);
      const key = behaviorRunKey(projectId, parsed.data.id);
      const record: Omit<RunRecord, "bytes"> = {
        key,
        projectId,
        runId: parsed.data.id,
        createdAt: parsed.data.createdAt,
        data,
      };
      const meta: Omit<RunMeta, "bytes"> = {
        key,
        projectId,
        runId: parsed.data.id,
        modelId: parsed.data.modelId,
        createdAt: parsed.data.createdAt,
      };
      const bytes = measureRecord(record, meta);
      if (bytes > caps.totalBytes)
        throw new BehaviorRunTooLarge(
          `This run needs ${bytes} bytes of local storage, exceeding the ${caps.totalBytes}-byte saved-run budget on its own.`,
        );
      const db = await open();
      try {
        await runTransaction<void>(
          db,
          [RUNS, META],
          "readwrite",
          (stores, settle, fail) => {
            const runKeys = stores[RUNS].getAllKeys();
            const metas = stores[META].getAll();
            runKeys.onsuccess = () => {
              metas.onsuccess = () => {
                try {
                  // Meta twins are indexed per project then per run id, so
                  // hostile identifiers can never interleave into another
                  // record's accounting the way a concatenated key would.
                  const metaByProject = new Map<string, Map<string, RunMeta>>();
                  for (const entry of metas.result as RunMeta[]) {
                    if (
                      !Array.isArray(entry.key) ||
                      typeof entry.key[0] !== "string" ||
                      typeof entry.key[1] !== "string"
                    )
                      continue;
                    const byRun =
                      metaByProject.get(entry.key[0]) ??
                      new Map<string, RunMeta>();
                    byRun.set(entry.key[1], entry);
                    metaByProject.set(entry.key[0], byRun);
                  }
                  // Only well-formed composite keys are ours; a record whose
                  // key or meta twin cannot be accounted for weighs the whole
                  // budget and sorts as the oldest, so pressure evicts it
                  // before displacing any readable run.
                  const queue: Accounted[] = (runKeys.result as IDBValidKey[])
                    .flatMap((existing): [string, string][] => {
                      if (
                        Array.isArray(existing) &&
                        existing.length === 2 &&
                        typeof existing[0] === "string" &&
                        typeof existing[1] === "string"
                      )
                        return [[existing[0], existing[1]]];
                      return [];
                    })
                    .filter(
                      ([project, id]) =>
                        !(project === projectId && id === parsed.data.id),
                    )
                    .map((key): Accounted => {
                      const twin = metaByProject.get(key[0])?.get(key[1]);
                      const trusted =
                        twin &&
                        Number.isFinite(twin.bytes) &&
                        twin.bytes >= 0 &&
                        typeof twin.createdAt === "string"
                          ? twin
                          : null;
                      return {
                        key,
                        createdAt: trusted?.createdAt ?? "",
                        bytes: trusted ? trusted.bytes : caps.totalBytes,
                      };
                    })
                    .sort(
                      (a, b) =>
                        a.createdAt.localeCompare(b.createdAt) ||
                        a.key[0].localeCompare(b.key[0]) ||
                        a.key[1].localeCompare(b.key[1]),
                    );
                  const evicted: [string, string][] = [];
                  let totalKept = queue.length;
                  let bytesKept = queue.reduce(
                    (sum, entry) => sum + entry.bytes,
                    0,
                  );
                  let projectKept = queue.filter(
                    (entry) => entry.key[0] === projectId,
                  ).length;
                  const evictOldest = (inProjectOnly: boolean) => {
                    const index = queue.findIndex(
                      (entry) => !inProjectOnly || entry.key[0] === projectId,
                    );
                    if (index < 0) return false;
                    const [victim] = queue.splice(index, 1);
                    evicted.push(victim.key);
                    totalKept--;
                    bytesKept -= victim.bytes;
                    if (victim.key[0] === projectId) projectKept--;
                    return true;
                  };
                  // Eviction is oldest-first, and happens only now that the
                  // new record is validated and measured: per-project cap,
                  // then global count, then the byte budget.
                  while (projectKept + 1 > caps.perProject)
                    if (!evictOldest(true)) break;
                  while (totalKept + 1 > caps.global)
                    if (!evictOldest(false)) break;
                  while (bytesKept + bytes > caps.totalBytes && totalKept > 0)
                    if (!evictOldest(false)) break;
                  if (bytesKept + bytes > caps.totalBytes)
                    return fail(
                      new BehaviorRunTooLarge(
                        `Saving this run would need ${bytesKept + bytes} bytes of local storage, over the ${caps.totalBytes}-byte budget.`,
                      ),
                    );
                  for (const victim of evicted) {
                    stores[RUNS].delete(victim);
                    stores[META].delete(victim);
                  }
                  stores[RUNS].put({ ...record, bytes });
                  stores[META].put({ ...meta, bytes });
                  settle(undefined);
                } catch (error) {
                  fail(error);
                }
              };
            };
          },
        );
      } finally {
        db.close();
      }
    },

    async remove(projectId, runId) {
      if (!factory) unavailable();
      const db = await open();
      try {
        await runTransaction<void>(
          db,
          [RUNS, META],
          "readwrite",
          (stores, settle) => {
            const key = behaviorRunKey(projectId, runId);
            stores[RUNS].delete(key);
            stores[META].delete(key);
            settle(undefined);
          },
        );
      } finally {
        db.close();
      }
    },

    async removeProject(projectId) {
      if (!factory) unavailable();
      const db = await open();
      try {
        await runTransaction<void>(
          db,
          [RUNS, META],
          "readwrite",
          (stores, settle) => {
            const range = projectRange(projectId);
            stores[RUNS].delete(range);
            stores[META].delete(range);
            settle(undefined);
          },
        );
      } finally {
        db.close();
      }
    },
  };
}

/** The production repository: native IndexedDB, or an object whose every
 * operation fails explicitly. */
export function browserBehaviorRunRepository(): BehaviorRunRepository {
  return createBehaviorRunRepository(
    typeof indexedDB === "undefined" ? undefined : indexedDB,
  );
}

import { openDatabase, runTransaction } from "./idb";

/** One uncommitted long-form text — a single field, or a whole serialized
 * form — namespaced by project, record, and field so a draft can never
 * leak across projects or records. `base` is the committed text the draft
 * was written against; comparing it with the current committed text is
 * what makes a stale draft visible instead of silently applied. */
export type DraftRecord = {
  projectId: string;
  recordId: string;
  field: string;
  content: string;
  base: string;
  savedAt: string;
};

/** Where a draft lives. Field is a caller-chosen name, e.g. the form field
 * key or "form" for a whole serialized form. */
export type DraftKey = {
  projectId: string;
  recordId: string;
  field: string;
};

export const DRAFT_DATABASE = "vizio-drafts";
export const DRAFT_LIMIT = 100;
export const DRAFT_BYTES = 512 * 1024;
/** One draft larger than this is skipped, not truncated: truncation would
 * present damaged text as recoverable. It stays in memory only. */
export const DRAFT_FIELD_CHARS = 32 * 1024;

const STORE = "drafts";
const encoder = new TextEncoder();
type StoredDraft = DraftRecord;

/** Why a `write` did or did not keep a recoverable draft. */
export type DraftWriteResult = "stored" | "removed" | "over-cap" | "invalid";

export interface DraftRepository {
  read(
    projectId: string,
    recordId: string,
    field: string,
  ): Promise<DraftRecord | null>;
  /** Persist one draft within the bounds. `over-cap` and `invalid` mean
   * nothing was stored — the text is not recoverable, and callers should
   * say so instead of implying a safety net. */
  write(
    draft: DraftKey & { content: string; base: string },
  ): Promise<DraftWriteResult>;
  remove(projectId: string, recordId: string, field: string): Promise<void>;
  /** Every draft of one record — call when the record itself is deleted. */
  removeRecord(projectId: string, recordId: string): Promise<void>;
  /** Every draft of one project — call when the project is deleted. */
  removeProject(projectId: string): Promise<void>;
}

function validKey({ projectId, recordId, field }: DraftKey) {
  return (
    typeof projectId === "string" &&
    projectId.length > 0 &&
    projectId.length <= 200 &&
    typeof recordId === "string" &&
    recordId.length > 0 &&
    recordId.length <= 200 &&
    typeof field === "string" &&
    field.length > 0 &&
    field.length <= 200
  );
}

/** A stored record may predate a schema change or come from a tampered
 * store; unreadable drafts are ignored, never thrown at the editor. */
function decode(value: unknown): DraftRecord | null {
  const d = value as StoredDraft;
  if (
    !d ||
    typeof d.projectId !== "string" ||
    typeof d.recordId !== "string" ||
    typeof d.field !== "string" ||
    typeof d.content !== "string" ||
    typeof d.base !== "string" ||
    typeof d.savedAt !== "string" ||
    !Number.isFinite(Date.parse(d.savedAt))
  )
    return null;
  return d;
}

function keyOf(d: { projectId: string; recordId: string; field: string }) {
  return [d.projectId, d.recordId, d.field];
}

/** Oldest first, so bounded storage always evicts the stalest drafts. */
function oldestFirst(a: DraftRecord, b: DraftRecord) {
  const byTime = a.savedAt.localeCompare(b.savedAt);
  return byTime !== 0
    ? byTime
    : `${a.projectId}\n${a.recordId}\n${a.field}`.localeCompare(
        `${b.projectId}\n${b.recordId}\n${b.field}`,
      );
}

export function createDraftRepository(
  factory: IDBFactory | undefined,
  {
    maxEntries = DRAFT_LIMIT,
    maxBytes = DRAFT_BYTES,
    maxFieldChars = DRAFT_FIELD_CHARS,
  } = {},
): DraftRepository {
  const open = () =>
    openDatabase(factory, DRAFT_DATABASE, 1, (db) =>
      db.createObjectStore(STORE, {
        keyPath: ["projectId", "recordId", "field"],
      }),
    );

  // `savedAt` must be strictly increasing within this repository instance so
  // that drafts written in the same millisecond still evict oldest-first. The
  // plain wall clock alone would tie them and fall back to key order, keeping
  // the wrong draft.
  let lastSavedAtMs = 0;

  return {
    async read(projectId, recordId, field) {
      const db = await open();
      try {
        const record = await runTransaction<StoredDraft | undefined>(
          db,
          [STORE],
          "readonly",
          (stores, settle) => {
            const request = stores[STORE].get([projectId, recordId, field]);
            request.onsuccess = () => settle(request.result);
          },
        );
        return record ? decode(record) : null;
      } finally {
        db.close();
      }
    },
    async write(draft) {
      if (!validKey(draft)) return "invalid";
      // Nothing to recover once the text matches its committed base.
      if (draft.content === draft.base) {
        await this.remove(draft.projectId, draft.recordId, draft.field);
        return "removed";
      }
      if (
        draft.content.length > maxFieldChars ||
        draft.base.length > maxFieldChars ||
        encoder.encode(draft.content).byteLength +
          encoder.encode(draft.base).byteLength >
          maxBytes ||
        maxEntries < 1
      )
        return "over-cap";
      const db = await open();
      try {
        await runTransaction<void>(
          db,
          [STORE],
          "readwrite",
          (stores, settle) => {
            const now = Date.now();
            lastSavedAtMs = now > lastSavedAtMs ? now : lastSavedAtMs + 1;
            stores[STORE].put({
              projectId: draft.projectId,
              recordId: draft.recordId,
              field: draft.field,
              content: draft.content,
              base: draft.base,
              savedAt: new Date(lastSavedAtMs).toISOString(),
            });
            // Enforce the bounds inside the same transaction, evicting the
            // oldest drafts first. The draft just written is always the
            // newest, so it survives unless it is the only one left.
            const all = stores[STORE].getAll();
            all.onsuccess = () => {
              const entries = (all.result as unknown[])
                .map(decode)
                .filter((d): d is DraftRecord => d !== null);
              let bytes = 0;
              for (const entry of entries)
                bytes +=
                  encoder.encode(entry.content).byteLength +
                  encoder.encode(entry.base).byteLength;
              const stale = entries.sort(oldestFirst);
              while (
                (entries.length > maxEntries || bytes > maxBytes) &&
                stale.length > 1
              ) {
                const evict = stale.shift()!;
                bytes -=
                  encoder.encode(evict.content).byteLength +
                  encoder.encode(evict.base).byteLength;
                stores[STORE].delete(keyOf(evict));
              }
              settle(undefined);
            };
          },
        );
        return "stored";
      } finally {
        db.close();
      }
    },
    async remove(projectId, recordId, field) {
      const db = await open();
      try {
        await runTransaction<void>(
          db,
          [STORE],
          "readwrite",
          (stores, settle) => {
            stores[STORE].delete([projectId, recordId, field]);
            settle(undefined);
          },
        );
      } finally {
        db.close();
      }
    },
    async removeRecord(projectId, recordId) {
      const db = await open();
      try {
        await runTransaction<void>(
          db,
          [STORE],
          "readwrite",
          (stores, settle) => {
            const all = stores[STORE].getAll();
            all.onsuccess = () => {
              for (const entry of (all.result as unknown[])
                .map(decode)
                .filter((d): d is DraftRecord => d !== null))
                if (
                  entry.projectId === projectId &&
                  entry.recordId === recordId
                )
                  stores[STORE].delete(keyOf(entry));
              settle(undefined);
            };
          },
        );
      } finally {
        db.close();
      }
    },
    async removeProject(projectId) {
      const db = await open();
      try {
        await runTransaction<void>(
          db,
          [STORE],
          "readwrite",
          (stores, settle) => {
            const all = stores[STORE].getAll();
            all.onsuccess = () => {
              for (const entry of (all.result as unknown[])
                .map(decode)
                .filter((d): d is DraftRecord => d !== null))
                if (entry.projectId === projectId)
                  stores[STORE].delete(keyOf(entry));
              settle(undefined);
            };
          },
        );
      } finally {
        db.close();
      }
    },
  };
}

const shared = new WeakMap<IDBFactory, DraftRepository>();
let withoutStorage: DraftRepository | null = null;

/** The process-wide draft store, resolved against whatever IndexedDB the
 * current context exposes. Injected test factories get their own isolated
 * store; the browser reuses one per tab. */
export function sharedDraftRepository(): DraftRepository {
  let factory: IDBFactory | undefined;
  try {
    factory = window.indexedDB;
  } catch {
    factory = undefined;
  }
  if (!factory) {
    withoutStorage ??= createDraftRepository(undefined);
    return withoutStorage;
  }
  let store = shared.get(factory);
  if (!store) {
    store = createDraftRepository(factory);
    shared.set(factory, store);
  }
  return store;
}

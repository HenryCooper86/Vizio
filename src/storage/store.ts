import type { ErrorCode } from "../design/errors";
import type { Design } from "../design/types";
import { parseDesign } from "../design/schema";
import type { CustomPartSpec } from "../parts/custom";
import { deleteCustomPart, listCustomParts, saveCustomPart, type PartSaveResult } from "./customParts";

export type DesignSummary = { id: string; name: string; updatedAt: string };
export type SaveResult = { ok: true; updatedAt?: string } | { ok: false; message: string; code?: ErrorCode };

const PREFIX = "vizio-maker-v1:";
const INDEX_KEY = `${PREFIX}index`;
const LAST_KEY = `${PREFIX}last`;
const designKey = (id: string) => `${PREFIX}design:${id}`;
/** The storage key a design is saved under (for `storage` events). */
export const designStorageKey = designKey;
const SAVE_FAILED = "Couldn't save on this device. Export a JSON backup to keep your work.";

function defaultStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

const DESIGN_PREFIX = `${PREFIX}design:`;
const CORRUPT_KEY = `${PREFIX}index.corrupt`;

type IndexRead = { entries: DesignSummary[]; rebuilt: boolean; raw: string | null };

function scanDesigns(s: Storage): DesignSummary[] {
  const out: DesignSummary[] = [];
  for (let i = 0; i < s.length; i++) {
    const k = s.key(i);
    if (!k || !k.startsWith(DESIGN_PREFIX)) continue;
    const d = loadDesign(k.slice(DESIGN_PREFIX.length), s);
    if (d) out.push({ id: d.id, name: d.name, updatedAt: d.updatedAt });
  }
  return out;
}

function readIndex(s: Storage): IndexRead {
  let raw: string | null = null;
  try {
    raw = s.getItem(INDEX_KEY);
    if (raw === null) {
      // No index: a first visit, or the key alone was lost. Designs still stored are found
      // again, or the next save would write an index without them.
      const found = scanDesigns(s);
      return { entries: found, rebuilt: found.length > 0, raw };
    }
    const v = JSON.parse(raw);
    if (
      Array.isArray(v) &&
      v.every((e) => e && typeof e.id === "string" && typeof e.name === "string" && typeof e.updatedAt === "string")
    ) {
      return { entries: v as DesignSummary[], rebuilt: false, raw };
    }
  } catch {
    /* fall through to rebuild */
  }
  return { entries: scanDesigns(s), rebuilt: true, raw };
}

function writeIndex(s: Storage, r: IndexRead, entries: DesignSummary[]): void {
  if (r.rebuilt && r.raw !== null && s.getItem(CORRUPT_KEY) === null) s.setItem(CORRUPT_KEY, r.raw);
  s.setItem(INDEX_KEY, JSON.stringify(entries));
}

export function loadDesign(id: string, storage?: Storage): Design | null {
  try {
    const s = storage ?? defaultStorage();
    if (!s) return null;
    const raw = s.getItem(designKey(id));
    if (raw === null) return null;
    return parseDesign(JSON.parse(raw));
  } catch {
    return null;
  }
}

/** The stored copy's `updatedAt`, without parsing the whole design. */
export function storedUpdatedAt(id: string, storage?: Storage): string | null {
  try {
    const s = storage ?? defaultStorage();
    const raw = s?.getItem(designKey(id));
    if (!raw) return null;
    const v: unknown = JSON.parse(raw);
    const at = v && typeof v === "object" ? (v as { updatedAt?: unknown }).updatedAt : undefined;
    return typeof at === "string" ? at : null;
  } catch {
    return null;
  }
}

export function listDesigns(storage?: Storage): DesignSummary[] {
  try {
    const s = storage ?? defaultStorage();
    if (!s) return [];
    const index = readIndex(s).entries;
    const out: DesignSummary[] = [];
    for (const e of index) {
      const d = loadDesign(e.id, s);
      if (d) out.push({ id: d.id, name: d.name, updatedAt: d.updatedAt });
    }
    return out.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0));
  } catch {
    return [];
  }
}

export function saveDesign(d: Design, storage?: Storage): SaveResult {
  try {
    const s = storage ?? defaultStorage();
    if (!s) return { ok: false, message: SAVE_FAILED, code: "save-failed" };
    const saved: Design = { ...d, updatedAt: new Date().toISOString() };
    const r = readIndex(s);
    const key = designKey(saved.id);
    const previous = s.getItem(key);
    s.setItem(key, JSON.stringify(saved));
    const summary = { id: saved.id, name: saved.name, updatedAt: saved.updatedAt };
    const next = r.entries.filter((e) => e.id !== saved.id);
    next.push(summary);
    try {
      writeIndex(s, r, next);
    } catch {
      // A failed save leaves the record as it was, so the stored copy never
      // claims an edit the maker was told wasn't saved (A43). Other tabs
      // still get a storage event for each write: this tab's edit, then the
      // old record put back. A tab with this design open and nothing pending
      // shows the edit as saved and ignores the second event, which is older
      // (useDesign), so it shows the rolled-back edit until it reloads; a
      // design that was new shows there as deleted. Left as is: it needs a
      // failed index write while two tabs have the same design open.
      try {
        if (previous === null) s.removeItem(key);
        else s.setItem(key, previous);
      } catch {
        /* nothing more to undo with */
      }
      return { ok: false, message: SAVE_FAILED, code: "save-failed" };
    }
    return { ok: true, updatedAt: saved.updatedAt };
  } catch {
    return { ok: false, message: SAVE_FAILED, code: "save-failed" };
  }
}

export function deleteDesign(id: string, storage?: Storage): void {
  try {
    const s = storage ?? defaultStorage();
    if (!s) return;
    s.removeItem(designKey(id));
    const r = readIndex(s);
    writeIndex(s, r, r.entries.filter((e) => e.id !== id));
  } catch {
    /* ignore */
  }
}

export function lastOpenedId(storage?: Storage): string | null {
  try {
    return (storage ?? defaultStorage())?.getItem(LAST_KEY) ?? null;
  } catch {
    return null;
  }
}

export function setLastOpened(id: string, storage?: Storage): void {
  try {
    (storage ?? defaultStorage())?.setItem(LAST_KEY, id);
  } catch {
    /* ignore */
  }
}

/** Everything the app stores, in one place, so a test (or another backend) can stand in for it. */
export type Store = {
  saveDesign(d: Design): SaveResult;
  loadDesign(id: string): Design | null;
  listDesigns(): DesignSummary[];
  deleteDesign(id: string): void;
  /** The stored copy's updatedAt, so a save never overwrites a newer one from another tab. */
  updatedAtOf(id: string): string | null;
  lastOpenedId(): string | null;
  setLastOpened(id: string): void;
  /** The maker's own parts on this device (src/storage/customParts.ts). */
  listCustomParts(): CustomPartSpec[];
  saveCustomPart(spec: CustomPartSpec): PartSaveResult;
  deleteCustomPart(id: string): PartSaveResult;
};

/** The store kept in `storage` (this device's localStorage when none is given). */
export function storeFor(storage?: Storage): Store {
  return {
    saveDesign: (d) => saveDesign(d, storage),
    loadDesign: (id) => loadDesign(id, storage),
    listDesigns: () => listDesigns(storage),
    deleteDesign: (id) => deleteDesign(id, storage),
    updatedAtOf: (id) => storedUpdatedAt(id, storage),
    lastOpenedId: () => lastOpenedId(storage),
    setLastOpened: (id) => setLastOpened(id, storage),
    listCustomParts: () => listCustomParts(storage),
    saveCustomPart: (spec) => saveCustomPart(spec, storage),
    deleteCustomPart: (id) => deleteCustomPart(id, storage),
  };
}

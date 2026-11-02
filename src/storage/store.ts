import type { Design } from "../design/types";
import { parseDesign } from "../design/schema";

export type DesignSummary = { id: string; name: string; updatedAt: string };
export type SaveResult = { ok: true } | { ok: false; message: string };

const PREFIX = "vizio-maker-v1:";
const INDEX_KEY = `${PREFIX}index`;
const LAST_KEY = `${PREFIX}last`;
const designKey = (id: string) => `${PREFIX}design:${id}`;
const SAVE_FAILED = "Couldn't save on this device. Export a JSON backup to keep your work.";

function defaultStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function readIndex(s: Storage): DesignSummary[] | null {
  try {
    const raw = s.getItem(INDEX_KEY);
    if (raw === null) return [];
    const v = JSON.parse(raw);
    if (!Array.isArray(v)) return null;
    return v.filter(
      (e): e is DesignSummary =>
        !!e && typeof e.id === "string" && typeof e.name === "string" && typeof e.updatedAt === "string",
    );
  } catch {
    return null;
  }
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

export function listDesigns(storage?: Storage): DesignSummary[] {
  try {
    const s = storage ?? defaultStorage();
    if (!s) return [];
    const index = readIndex(s) ?? [];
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
    if (!s) return { ok: false, message: SAVE_FAILED };
    const saved: Design = { ...d, updatedAt: new Date().toISOString() };
    const index = readIndex(s);
    s.setItem(designKey(saved.id), JSON.stringify(saved));
    const summary = { id: saved.id, name: saved.name, updatedAt: saved.updatedAt };
    // An unreadable index is rebuilt from this entry only; other records stay on disk.
    const next = (index ?? []).filter((e) => e.id !== saved.id);
    next.push(summary);
    s.setItem(INDEX_KEY, JSON.stringify(next));
    return { ok: true };
  } catch {
    return { ok: false, message: SAVE_FAILED };
  }
}

export function deleteDesign(id: string, storage?: Storage): void {
  try {
    const s = storage ?? defaultStorage();
    if (!s) return;
    s.removeItem(designKey(id));
    const index = readIndex(s);
    if (index) s.setItem(INDEX_KEY, JSON.stringify(index.filter((e) => e.id !== id)));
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

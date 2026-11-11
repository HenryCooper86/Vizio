// The maker's own parts on this device: one record under
// `vizio-maker-v1:parts`, `{ "v": 1, "parts": [spec, …] }` (rulings R151).
// Designs never live here, so nothing done to this record can lose one: each
// design keeps its own copy of the parts it places.
//
// Reading never throws. A record that isn't JSON, or holds specs that no
// longer check, is read for what is valid in it; the raw text is first kept
// under `parts.corrupt` (once, as the design index does), so nothing the maker
// typed is thrown away unseen. Writing reports a full or missing storage as a
// result, never as a throw.

import type { ErrorCode, ErrorParams } from "../design/errors";
import { CUSTOM_LIBRARY_MAX, parseCustomPart, type CustomPartSpec } from "../parts/custom";

const PREFIX = "vizio-maker-v1:";
export const CUSTOM_PARTS_KEY = `${PREFIX}parts`;
const CORRUPT_KEY = `${PREFIX}parts.corrupt`;

export const PART_SAVE_FAILED = "Couldn't save your part on this device. Storage may be full or turned off in this browser.";
export const PART_LIBRARY_FULL = `You have ${CUSTOM_LIBRARY_MAX} of your own parts, the most this device keeps. Delete one you don't use to make room.`;

export type PartSaveResult = { ok: true } | { ok: false; message: string; code: ErrorCode; params?: ErrorParams };

function defaultStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

type Read = { parts: CustomPartSpec[]; damaged: boolean; raw: string | null };

function read(s: Storage): Read {
  const raw = s.getItem(CUSTOM_PARTS_KEY);
  if (raw === null) return { parts: [], damaged: false, raw };
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return { parts: [], damaged: true, raw };
  }
  const list = v && typeof v === "object" && Array.isArray((v as { parts?: unknown }).parts) ? (v as { parts: unknown[] }).parts : null;
  if (!list) return { parts: [], damaged: true, raw };
  const parts: CustomPartSpec[] = [];
  let damaged = false;
  for (const item of list) {
    const spec = parseCustomPart(item);
    if (!spec || parts.some((p) => p.id === spec.id) || parts.length >= CUSTOM_LIBRARY_MAX) damaged = true;
    else parts.push(spec);
  }
  return { parts, damaged, raw };
}

function write(s: Storage, r: Read, parts: CustomPartSpec[]): void {
  if (r.damaged && r.raw !== null && s.getItem(CORRUPT_KEY) === null) s.setItem(CORRUPT_KEY, r.raw);
  s.setItem(CUSTOM_PARTS_KEY, JSON.stringify({ v: 1, parts }));
}

/** The maker's own parts, in the order they were made; whatever is valid when the record is damaged. */
export function listCustomParts(storage?: Storage): CustomPartSpec[] {
  try {
    const s = storage ?? defaultStorage();
    return s ? read(s).parts : [];
  } catch {
    return [];
  }
}

const failed = (): PartSaveResult => ({ ok: false, message: PART_SAVE_FAILED, code: "part-save-failed" });

/** Adds the part, or replaces the one with its id in place. */
export function saveCustomPart(spec: CustomPartSpec, storage?: Storage): PartSaveResult {
  try {
    const s = storage ?? defaultStorage();
    if (!s) return failed();
    const r = read(s);
    const at = r.parts.findIndex((p) => p.id === spec.id);
    if (at < 0 && r.parts.length >= CUSTOM_LIBRARY_MAX) return { ok: false, message: PART_LIBRARY_FULL, code: "part-library-full", params: { max: String(CUSTOM_LIBRARY_MAX) } };
    const parts = at < 0 ? [...r.parts, spec] : r.parts.map((p, i) => (i === at ? spec : p));
    write(s, r, parts);
    return { ok: true };
  } catch {
    return failed();
  }
}

/** Removes the part from this device's library. Designs that use it keep their own copy. */
export function deleteCustomPart(id: string, storage?: Storage): PartSaveResult {
  try {
    const s = storage ?? defaultStorage();
    if (!s) return failed();
    const r = read(s);
    if (!r.parts.some((p) => p.id === id) && !r.damaged) return { ok: true };
    write(s, r, r.parts.filter((p) => p.id !== id));
    return { ok: true };
  } catch {
    return failed();
  }
}

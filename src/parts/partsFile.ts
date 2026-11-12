// The maker's own parts as a file, to move them to another device or hand
// them to a friend (rulings R153). The file is `{ "vizioParts": 1, "parts":
// [spec, …] }`. Reading trusts nothing: the size is capped before parsing,
// and every entry goes through `parseCustomPart`, the same strict check a
// design's own parts get, so a file can only ever add valid specs.

import { parseCustomPart, type CustomPartSpec } from "./custom";

export const PARTS_FILE_MARK = "vizioParts";
export const PARTS_FILE_VERSION = 1;
/** Far above 100 parts of 40 pins, far below anything that would stall the page. */
export const PARTS_FILE_MAX_CHARS = 1_000_000;
/** Entries looked at; the rest of an over-long list is counted as skipped. */
export const PARTS_FILE_MAX_ENTRIES = 500;
export const PARTS_FILE_NAME = "my-parts.vizio-parts.json";

export function partsFileText(specs: readonly CustomPartSpec[]): string {
  return JSON.stringify({ [PARTS_FILE_MARK]: PARTS_FILE_VERSION, parts: specs }, null, 2);
}

export type PartsFileResult =
  | { ok: true; parts: CustomPartSpec[]; skipped: number }
  | { ok: false; why: "too-big" | "not-parts" };

/** The valid specs in a parts file, each id once (the first wins), and how many entries were not valid. Never throws. */
export function readPartsFile(text: string): PartsFileResult {
  if (text.length > PARTS_FILE_MAX_CHARS) return { ok: false, why: "too-big" };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, why: "not-parts" };
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, why: "not-parts" };
  const o = raw as Record<string, unknown>;
  if (o[PARTS_FILE_MARK] !== PARTS_FILE_VERSION || !Array.isArray(o.parts)) return { ok: false, why: "not-parts" };
  const parts: CustomPartSpec[] = [];
  const seen = new Set<string>();
  let skipped = Math.max(0, o.parts.length - PARTS_FILE_MAX_ENTRIES);
  for (const entry of o.parts.slice(0, PARTS_FILE_MAX_ENTRIES)) {
    const spec = parseCustomPart(entry);
    if (!spec || seen.has(spec.id)) {
      skipped++;
      continue;
    }
    seen.add(spec.id);
    parts.push(spec);
  }
  return { ok: true, parts, skipped };
}

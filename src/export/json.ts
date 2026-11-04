// JSON backup and import. Import always assigns a fresh id so it can never
// overwrite a design the maker already has.

import { parseDesign } from "../design/schema";
import type { Design } from "../design/types";

const NOT_VIZIO = "This file isn't a Vizio design.";
const MAX_CHARS = 5_000_000;

export function designJson(d: Design): string {
  return JSON.stringify(d, null, 2);
}

export function importDesignJson(text: string): Design {
  if (text.length > MAX_CHARS) throw new Error(NOT_VIZIO);
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error(NOT_VIZIO);
  }
  let d: Design;
  try {
    d = parseDesign(raw);
  } catch (e) {
    const why = e instanceof Error ? e.message : "";
    throw new Error(why ? `${NOT_VIZIO} ${why}` : NOT_VIZIO);
  }
  const now = new Date().toISOString();
  return { ...d, id: crypto.randomUUID(), createdAt: now, updatedAt: now };
}

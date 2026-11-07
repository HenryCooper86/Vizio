// JSON backup and import. Import always assigns a fresh id so it can never
// overwrite a design the maker already has.

import { CodedError } from "../design/errors";
import { parseDesign } from "../design/schema";
import type { Design } from "../design/types";

const NOT_VIZIO = "This file isn't a Vizio design.";
const MAX_CHARS = 5_000_000;

export function designJson(d: Design): string {
  return JSON.stringify(d, null, 2);
}

export function importDesignJson(text: string): Design {
  if (text.length > MAX_CHARS) throw new CodedError("not-vizio", NOT_VIZIO);
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new CodedError("not-vizio", NOT_VIZIO);
  }
  let d: Design;
  try {
    d = parseDesign(raw);
  } catch (e) {
    const why = e instanceof Error ? e.message : "";
    const message = why ? `${NOT_VIZIO} ${why}` : NOT_VIZIO;
    if (e instanceof CodedError && e.code === "unknown-part") throw new CodedError("not-vizio-unknown-part", message, e.params);
    if (e instanceof CodedError && e.code === "design-damaged") throw new CodedError("not-vizio-damaged", message);
    throw new Error(message);
  }
  const now = new Date().toISOString();
  return { ...d, id: crypto.randomUUID(), createdAt: now, updatedAt: now };
}

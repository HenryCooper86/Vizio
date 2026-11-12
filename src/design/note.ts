import { NOTE_MAX } from "./types";

// Control characters other than a line break, and the bidirectional overrides.
// eslint-disable-next-line no-control-regex
const NOTE_BAD = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g;

/** A part's note as it is kept: text only, no control characters, at most NOTE_MAX; blank is no note. */
export function cleanNote(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.replace(/\r\n?/g, "\n").replace(NOTE_BAD, "").trim().slice(0, NOTE_MAX).trim();
}

// Notices that child components raise as plain English text. This finds the
// code (and params) for the ones that have Chinese, so the notice bar and the
// diagram can show them in the maker's language. English text is unchanged.

import { CABLES_LIMIT_MESSAGE, OWN_PARTS_LIMIT_MESSAGE, PARTS_LIMIT_MESSAGE, WIRES_LIMIT_MESSAGE } from "../design/commands";
import type { ErrorCode, ErrorParams } from "../design/errors";
import { MAX_CABLES, MAX_PARTS, MAX_WIRES } from "../design/types";
import { CUSTOM_LIBRARY_MAX, CUSTOM_PARTS_PER_DESIGN } from "../parts/custom";
import { PART_LIBRARY_FULL, PART_SAVE_FAILED } from "../storage/customParts";
import { errorText } from "../i18n/errors";
import type { Lang } from "../i18n/lang";

export const SUMMARY_DOWNLOADED = "Summary downloaded — open it and print to save as PDF.";

const KNOWN: { text: string; code: ErrorCode; params?: ErrorParams }[] = [
  { text: PARTS_LIMIT_MESSAGE, code: "limit-parts", params: { max: String(MAX_PARTS) } },
  { text: WIRES_LIMIT_MESSAGE, code: "limit-wires", params: { max: String(MAX_WIRES) } },
  { text: CABLES_LIMIT_MESSAGE, code: "limit-cables", params: { max: String(MAX_CABLES) } },
  { text: OWN_PARTS_LIMIT_MESSAGE, code: "limit-own-parts", params: { max: String(CUSTOM_PARTS_PER_DESIGN) } },
  { text: PART_SAVE_FAILED, code: "part-save-failed" },
  { text: PART_LIBRARY_FULL, code: "part-library-full", params: { max: String(CUSTOM_LIBRARY_MAX) } },
  { text: SUMMARY_DOWNLOADED, code: "summary-downloaded" },
];

/** The code and params for a known English notice text, or none. */
export function knownNotice(text: string): { code?: ErrorCode; params?: ErrorParams } {
  const k = KNOWN.find((x) => x.text === text);
  return k ? { code: k.code, params: k.params } : {};
}

/** A known notice text in `lang`; anything else as given. */
export function localizeNote(lang: Lang, text: string): string {
  const k = knownNotice(text);
  return errorText(lang, k.code, k.params, text);
}

/** After Export → Embed code: the iframe is on the clipboard, or (no clipboard) in a downloaded file. */
export const EMBED_COPIED = "Embed code copied. Paste it into your page's HTML.";
export const EMBED_DOWNLOADED = "This browser couldn't copy the embed code, so it was downloaded as a file.";

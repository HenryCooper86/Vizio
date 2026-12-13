// Errors and notices keep their English text and also carry a machine-readable
// code, so the interface can show them in the maker's language. Anything
// without a code just shows its English text.

export type ErrorCode =
  | "save-failed"
  | "design-damaged"
  | "unknown-part"
  | "link-unreadable"
  | "link-too-long"
  | "link-no-support"
  | "link-unopenable"
  | "link-legacy"
  | "link-design-damaged"
  | "link-unknown-part"
  | "import-load-failed"
  | "chunk-load-failed"
  | "share-failed"
  | "other-tab-unopenable"
  | "design-unopenable"
  | "not-vizio"
  | "not-vizio-damaged"
  | "not-vizio-unknown-part"
  | "price-usd"
  | "price-cny"
  | "changed-in-other-tab"
  | "deleted-in-other-tab"
  | "open-refused-unsaved"
  | "open-refused-conflict"
  | "open-anyway"
  | "link-copied"
  | "edits-kept"
  | "png-failed"
  | "limit-parts"
  | "limit-wires"
  | "limit-cables"
  | "limit-own-parts"
  | "part-save-failed"
  | "part-library-full"
  | "summary-downloaded"
  | "embed-copied"
  | "embed-downloaded"
  | "wokwi-too-large"
  | "wokwi-not-json"
  | "wokwi-not-diagram"
  | "wokwi-too-big"
  | "wokwi-limit-parts"
  | "wokwi-limit-wires"
  | "wokwi-nothing";

export type ErrorParams = Record<string, string>;

export class CodedError extends Error {
  code: ErrorCode;
  params: ErrorParams;
  constructor(code: ErrorCode, englishMessage: string, params: ErrorParams = {}) {
    super(englishMessage);
    this.name = "CodedError";
    this.code = code;
    this.params = params;
  }
}

/** What a thrown value says: its message, with its code and params when it has them. */
export function describeError(
  e: unknown,
  fallback: { text: string; code?: ErrorCode },
): { text: string; code?: ErrorCode; params?: ErrorParams } {
  if (e instanceof CodedError) return { text: e.message, code: e.code, params: e.params };
  if (e instanceof Error && e.message) return { text: e.message };
  return fallback;
}

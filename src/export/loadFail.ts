// Export code loads on demand. A failed load (offline, a stale tab after a
// deploy) has a technical browser message, so the maker gets one plain line.

import { CodedError, type ErrorCode } from "../design/errors";

export const LOAD_FAIL = "Couldn't load that export. Check your connection and try again.";
export const IMPORT_LOAD_FAIL = "Couldn't load the importer. Check your connection and try again.";

/**
 * Wraps an `import()`: any failure to load becomes the plain message, which
 * says what couldn't load (an export by default).
 */
export function load<T>(p: Promise<T>, message: string = LOAD_FAIL): Promise<T> {
  const code: ErrorCode = message === IMPORT_LOAD_FAIL ? "import-load-failed" : "chunk-load-failed";
  return p.catch(() => {
    throw new CodedError(code, message);
  });
}

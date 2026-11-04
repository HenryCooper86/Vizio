// Export code loads on demand. A failed load (offline, a stale tab after a
// deploy) has a technical browser message, so the maker gets one plain line.

export const LOAD_FAIL = "Couldn't load that export. Check your connection and try again.";

/** Wraps an `import()`: any failure to load becomes the plain message. */
export function load<T>(p: Promise<T>): Promise<T> {
  return p.catch(() => {
    throw new Error(LOAD_FAIL);
  });
}

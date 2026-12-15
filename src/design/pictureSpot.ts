// Where a part sits in the Picture view (R186) or on its breadboard (R187): the
// middle of the part itself, in hundredths of a millimetre (so a part's pins sit
// exactly in the breadboard's 2.54 mm holes), and how many quarter turns clockwise it has been given.
// Kept apart from `x` and `y`, which are the diagram's: the two drawings have
// different sizes, so one set of places can't serve both.

export type PictureSpot = { x: number; y: number; turn?: 1 | 2 | 3 };

/** Far past any real layout; a place beyond it is damage. */
const FAR = 20_000;

/** A place from a file, a link or a drag, rounded; null when it isn't one. */
export function cleanSpot(raw: unknown): PictureSpot | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { x, y, turn } = raw as Record<string, unknown>;
  const ok = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= FAR;
  if (!ok(x) || !ok(y)) return null;
  // `+ 0` turns a rounded -0 into 0, so equal places are equal text.
  const at = { x: Math.round(x * 100) / 100 + 0, y: Math.round(y * 100) / 100 + 0 };
  return turn === 1 || turn === 2 || turn === 3 ? { ...at, turn } : at;
}

export const sameSpot = (a: PictureSpot, b: PictureSpot) => a.x === b.x && a.y === b.y && (a.turn ?? 0) === (b.turn ?? 0);

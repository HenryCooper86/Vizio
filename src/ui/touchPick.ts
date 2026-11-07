// Picking a pin or port with a fingertip. Pins sit closer together than a
// finger is wide, so the tap only counts when there is a clear winner.

/** How far (screen px) a tap may be from a pin centre and still count. */
export const TOUCH_RADIUS = 22;
/** How much farther the runner-up must be (screen px) for the nearest to win. */
export const CLEAR_MARGIN = 8;

export type TouchPick<T> = { kind: "pick"; item: T } | { kind: "ambiguous" } | { kind: "none" };

/** Candidates and the tap are in the same screen-pixel space. */
export function pickNearest<T>(
  candidates: { item: T; x: number; y: number }[],
  at: { x: number; y: number },
): TouchPick<T> {
  let best: { item: T; d: number } | null = null;
  let second = Infinity;
  for (const c of candidates) {
    const d = Math.hypot(c.x - at.x, c.y - at.y);
    if (!best || d < best.d) {
      if (best) second = best.d;
      best = { item: c.item, d };
    } else if (d < second) {
      second = d;
    }
  }
  if (!best || best.d > TOUCH_RADIUS) return { kind: "none" };
  if (second - best.d >= CLEAR_MARGIN) return { kind: "pick", item: best.item };
  return { kind: "ambiguous" };
}

/**
 * The candidates that decide a tap, nearest first: the nearest one within
 * reach, and every other one less than CLEAR_MARGIN farther (each of those
 * makes the tap ambiguous). Empty when nothing is within reach.
 */
export function contenders<T>(candidates: { item: T; x: number; y: number }[], at: { x: number; y: number }): T[] {
  const near = candidates
    .map((c) => ({ item: c.item, d: Math.hypot(c.x - at.x, c.y - at.y) }))
    .sort((a, b) => a.d - b.d);
  if (!near.length || near[0].d > TOUCH_RADIUS) return [];
  return near.filter((c) => c.d - near[0].d < CLEAR_MARGIN).map((c) => c.item);
}

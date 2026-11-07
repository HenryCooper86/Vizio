import type { TourTarget } from "../tutorial/steps";

/** Same split as BottomPanel's WIDE: at or below it the tables are tabs. */
export const TABLE_TABS_AT = 1100;
/** At or below this width the card docks at the bottom. */
export const DOCK_AT = 759;

/** The one HTML element a step points at, or null for pin-only steps and missing elements. */
export function htmlTarget(
  targets: TourTarget[],
  drawerOpen: boolean,
  width: number,
): Element | null {
  // The Parts button and the tile come as a pair: the tile once the drawer is open.
  const ordered = drawerOpen
    ? [...targets].sort(
        (a, b) => Number(b.kind === "tile") - Number(a.kind === "tile"),
      )
    : targets;
  for (const t of ordered) {
    if (t.kind === "pin") continue;
    let sel: string;
    if (t.kind === "parts-button") sel = '[data-tour="parts"]';
    else if (t.kind === "tile")
      sel = drawerOpen
        ? `[data-part-type="${CSS.escape(t.type)}"]`
        : '[data-tour="parts"]';
    else if (t.kind === "warnings") sel = '[data-tour="warnings"]';
    else if (t.kind === "part") sel = `[data-part="${CSS.escape(t.part)}"]`;
    else if (t.kind === "power-tab")
      sel =
        width <= TABLE_TABS_AT ? '[data-tour="power-tab"]' : '[data-tour="power"]';
    else
      sel =
        width <= TABLE_TABS_AT
          ? '[data-tour="pin-table-tab"]'
          : '[data-tour="pin-table"]';
    return document.querySelector(sel);
  }
  return null;
}

export type Box = { left: number; top: number; width: number; height: number };

export function boxOf(el: Element): Box {
  const r = el.getBoundingClientRect();
  return { left: r.left, top: r.top, width: r.width, height: r.height };
}

export const sameBox = (a: Box | null, b: Box | null) =>
  a === b ||
  (!!a &&
    !!b &&
    a.left === b.left &&
    a.top === b.top &&
    a.width === b.width &&
    a.height === b.height);

const GAP = 12;

const overlaps = (a: Box, b: Box) =>
  a.left < b.left + b.width &&
  b.left < a.left + a.width &&
  a.top < b.top + b.height &&
  b.top < a.top + a.height;

const clampBox = (
  x: number,
  y: number,
  c: { w: number; h: number },
  vw: number,
  vh: number,
) => ({
  left: Math.max(8, Math.min(x, vw - c.w - 8)),
  top: Math.max(8, Math.min(y, vh - c.h - 8)),
});

/** Beside the target (right, left, below, above), kept inside the viewport and off `avoid`; null if no spot qualifies. */
export function placeBeside(
  t: Box,
  c: { w: number; h: number },
  vw: number,
  vh: number,
  avoid: Box[] = [],
) {
  const spots = [
    [t.left + t.width + GAP, t.top],
    [t.left - c.w - GAP, t.top],
    [t.left, t.top + t.height + GAP],
    [t.left, t.top - c.h - GAP],
  ] as const;
  for (const [x, y] of spots) {
    if (
      x >= 8 &&
      y >= 8 &&
      x + c.w <= vw - 8 &&
      y + c.h <= vh - 8 &&
      !avoid.some((b) => overlaps({ left: x, top: y, width: c.w, height: c.h }, b))
    )
      return { left: x, top: y };
  }
  if (avoid.length > 0) return null;
  const [x, y] = spots[0];
  return clampBox(x, y, c, vw, vh);
}

/** In a corner of the diagram that does not cover any of the pins; the roomiest one if all do. */
export function placeInCorner(
  area: Box,
  pins: Box[],
  c: { w: number; h: number },
  vw: number,
  vh: number,
) {
  const m = 12;
  const corners = [
    [area.left + m, area.top + area.height - c.h - m],
    [area.left + area.width - c.w - m, area.top + area.height - c.h - m],
    [area.left + m, area.top + m],
    [area.left + area.width - c.w - m, area.top + m],
  ] as const;
  let best = clampBox(corners[0][0], corners[0][1], c, vw, vh);
  let bestHits = Infinity;
  for (const [x, y] of corners) {
    const p = clampBox(x, y, c, vw, vh);
    const box = { ...p, width: c.w, height: c.h };
    const hits = pins.filter((b) => overlaps(box, b)).length;
    if (hits < bestHits) {
      best = p;
      bestHits = hits;
    }
    if (hits === 0) break;
  }
  return best;
}

/** True when the rect lies fully inside the area. */
export const inside = (r: Box, area: Box) =>
  r.left >= area.left &&
  r.top >= area.top &&
  r.left + r.width <= area.left + area.width &&
  r.top + r.height <= area.top + area.height;

// Where the maker put the bench's parts by hand (R173): for each design, each
// moved part's offset from its laid-out place and its quarter turns. A
// convenience kept on this device, never part of a design; failures are
// swallowed (the arrangement then lasts for this visit).

import type { BenchPlace } from "./benchStage";

export const PLACES_KEY = "vizio-maker-v1:bench-places";
/** How many designs' arrangements are kept; the oldest go first. */
export const PLACES_DESIGNS_MAX = 40;
/** How far a part may be put from its laid-out place, mm: a stored value past it is dropped. */
export const PLACE_REACH = 2000;

type Stored = Record<string, Record<string, [number, number, number]>>;

function read(): Stored {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(PLACES_KEY) ?? "null");
    return raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Stored) : {};
  } catch {
    return {};
  }
}

const valid = (v: unknown): v is [number, number, number] =>
  Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === "number" && Number.isFinite(n)) && Math.abs(v[0]) <= PLACE_REACH && Math.abs(v[1]) <= PLACE_REACH && [0, 1, 2, 3].includes(v[2]);

/** The design's arrangement: only parts it still has, only values that make sense. */
export function loadPlaces(designId: string, partIds: readonly string[]): Map<string, BenchPlace> {
  const out = new Map<string, BenchPlace>();
  const mine = read()[designId];
  if (!mine || typeof mine !== "object") return out;
  for (const id of partIds) {
    const v = (mine as Record<string, unknown>)[id];
    if (valid(v) && (v[0] !== 0 || v[1] !== 0 || v[2] !== 0)) out.set(id, { x: v[0], y: v[1], turn: v[2] });
  }
  return out;
}

export function savePlaces(designId: string, places: ReadonlyMap<string, BenchPlace>) {
  try {
    const all = read();
    delete all[designId];
    if (places.size) all[designId] = Object.fromEntries([...places].map(([id, p]) => [id, [p.x, p.y, p.turn]]));
    const ids = Object.keys(all);
    for (const id of ids.slice(0, Math.max(0, ids.length - PLACES_DESIGNS_MAX))) delete all[id];
    localStorage.setItem(PLACES_KEY, JSON.stringify(all));
  } catch {
    /* storage is off or full: the arrangement lasts for this visit */
  }
}

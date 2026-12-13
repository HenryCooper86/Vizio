// The wiring guides' data (R181): for each part on each board, the design
// "Connect it for me" makes of the two and what it leaves. Pure, and the same
// on every run: ids and dates are fixed from the pair's name, so a rebuild
// gives the same pages and the same links.

import { planConnection, type ConnectPlan } from "../connect/plan";
import { addPart } from "../design/commands";
import { newDesign } from "../design/schema";
import type { Design } from "../design/types";
import { SITE_ADDRESS } from "../export/creditFooter";
import type { Lang } from "../i18n/lang";
import { CATALOG } from "../parts/catalog";
import type { PartDef } from "../parts/types";
import { partBox } from "../ui/layout";

/** The site's address with its scheme: the one name the exports' credit line also prints. */
export const SITE = `https://${SITE_ADDRESS}`;

export type WiringPair = { part: PartDef; board: PartDef; slug: string };

export const pairSlug = (partId: string, boardId: string) => `${partId}-on-${boardId}`;

/** Where a pair's page is, from the site's root. */
export const pairPath = (slug: string, lang: Lang) => (lang === "zh" ? `/wiring/zh/${slug}.html` : `/wiring/${slug}.html`);
/** The index page's address: a folder, whose file is index.html. */
export const indexPath = (lang: Lang): string => (lang === "zh" ? "/wiring/zh/" : "/wiring/");

const BOARDS = () => CATALOG.filter((p) => p.category === "Boards");
const PARTS = () => CATALOG.filter((p) => p.category !== "Boards" && p.category !== "Power");

/** A fixed UUID-shaped id from a name: the same pair always gets the same ids. */
function fixedId(name: string): string {
  // FNV-1a over the name, four times with different seeds, as 32 hex digits.
  let hex = "";
  for (let seed = 0; seed < 4; seed++) {
    let h = 0x811c9dc5 ^ (seed * 0x9e3779b1);
    for (let i = 0; i < name.length; i++) {
      h ^= name.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    hex += (h >>> 0).toString(16).padStart(8, "0");
  }
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

const DATE = "2026-01-01T00:00:00.000Z";

/** Replace every generated id and date by one fixed from the pair's slug. */
function settle<T extends { design: Design }>(slug: string, held: T): T {
  const ids = new Map<string, string>();
  const d = held.design;
  ids.set(d.id, fixedId(`${slug}/design`));
  d.parts.forEach((p, i) => ids.set(p.id, fixedId(`${slug}/part/${i}`)));
  d.wires.forEach((w, i) => ids.set(w.id, fixedId(`${slug}/wire/${i}`)));
  const swap = (value: unknown): unknown => {
    if (typeof value === "string") return ids.get(value) ?? value;
    if (Array.isArray(value)) return value.map(swap);
    if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, k === "createdAt" || k === "updatedAt" ? DATE : swap(v)]));
    return value;
  };
  return swap(held) as T;
}

export type WiringResult = {
  pair: WiringPair;
  /** The board's and the part's ids in `plan.design`. */
  boardId: string;
  partId: string;
  plan: ConnectPlan;
};

/**
 * The pair's design and plan, or null when the part has nothing to wire to a
 * board (it takes cables, or sits between two parts). The warnings' words in
 * the plan are in `lang`; everything else is the same in every language.
 */
export function wiringOf(part: PartDef, board: PartDef, lang: Lang = "en"): WiringResult | null {
  // Worked out once: the catalog never changes while a build or a server runs.
  const key = `${lang}/${pairSlug(part.id, board.id)}`;
  let held = WORKED.get(key);
  if (held === undefined) WORKED.set(key, (held = workOut(part, board, lang)));
  return held;
}
const WORKED = new Map<string, WiringResult | null>();

/** `wiringOf` without its memory: the tests use it to hold a second run to the first. */
export function workOut(part: PartDef, board: PartDef, lang: Lang = "en"): WiringResult | null {
  const slug = pairSlug(part.id, board.id);
  let d = newDesign(`${part.name} on ${board.name}`);
  const placedBoard = addPart(d, board.id, { x: 0, y: 0 });
  d = placedBoard.design;
  const boardBox = partBox(d.parts[0]);
  const placedPart = addPart(d, part.id, { x: boardBox.width + 220, y: 0 });
  d = placedPart.design;
  if (!placedBoard.partId || !placedPart.partId) return null;
  const plan = planConnection(d, placedPart.partId, { lang });
  if (!plan.ok) return null;
  const settled = settle(slug, plan);
  return { pair: { part, board, slug }, boardId: settled.board!, partId: settled.part, plan: settled };
}

/** Every pair that has a page, in the catalog's order: by part, then board. */
export function wiringPairs(): WiringPair[] {
  const out: WiringPair[] = [];
  for (const part of PARTS()) for (const board of BOARDS()) if (wiringOf(part, board)) out.push({ part, board, slug: pairSlug(part.id, board.id) });
  return out;
}

// The wiring guides' data (R181): for each part on each board, the design
// "Connect it for me" makes of the two and what it leaves. Pure, and the same
// on every run: ids and dates are fixed from the pair's name, so a rebuild
// gives the same pages and the same links.

import { planConnection, type ConnectPlan, type LeftPin } from "../connect/plan";
import { planWithParts } from "../connect/withParts";
import { SERIAL_SETTING } from "../connect/channels";
import { serialLine } from "../checks/rules/pinCapability";
import { addPart, movePart, setSetting } from "../design/commands";
import { newDesign } from "../design/schema";
import type { Design } from "../design/types";
import { SITE_ADDRESS } from "../export/creditFooter";
import type { Lang } from "../i18n/lang";
import { CATALOG, getPart } from "../parts/catalog";
import { defaultSettings, resolvePins, type PartDef } from "../parts/types";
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
  /** When the plan adds parts: the pins the two parts alone leave, each with the reason the extra part is for. Empty otherwise. */
  why: LeftPin[];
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
  // A serial part on a board whose main header has its serial port behind a switch: set it, and the page says so.
  const port = SERIAL_SETTING[board.id];
  if (port && resolvePins(part, defaultSettings(part)).some(serialLine)) d = setSetting(d, placedBoard.partId!, port.id, port.value);
  const boardBox = partBox(d.parts[0]);
  const placedPart = addPart(d, part.id, { x: boardBox.width + GAP, y: 0 });
  d = placedPart.design;
  if (!placedBoard.partId || !placedPart.partId) return null;
  const found = planWithParts(d, placedPart.partId, { lang });
  if (!found.ok) return null;
  // A socket the part needs is filled by a cable, which a page of wires can't give (the HDMI kit's
  // picture): with one left empty the part isn't finished, so there is no page.
  const cabled = (port: string) => found.design.cables.some((c) => [c.a, c.b].some((e) => e.part === placedPart.partId && e.port === port));
  if ((part.ports ?? []).some((q) => q.required && !cabled(q.id))) return null;
  const alone = found.added.length ? planConnection(d, placedPart.partId, { lang }) : null;
  const plan = { ...found, design: laidOut(found, placedBoard.partId), why: alone?.ok ? alone.left : [] };
  const { why, ...settled } = settle(slug, plan);
  return { pair: { part, board, slug }, why, boardId: settled.board!, partId: settled.part, plan: settled };
}

/**
 * The drawing's places, left to right the way the wires run: the board, then
 * what sits between (a level shifter, a motor driver), then the part, with a
 * supply under what it feeds.
 */
function laidOut(plan: ConnectPlan, boardId: string): Design {
  let d = plan.design;
  if (!plan.added.length) return d;
  const box = (id: string) => partBox(d.parts.find((p) => p.id === id)!);
  const between: string[] = [];
  const supplies: string[] = [];
  for (const id of plan.added) (getPart(d.parts.find((p) => p.id === id)!.type)!.category === "Power" ? supplies : between).push(id);
  let x = box(boardId).width + GAP;
  const columns: string[] = [...between, plan.part];
  for (const id of columns) {
    d = movePart(d, id, { x, y: 0 });
    x += box(id).width + GAP;
  }
  for (const id of supplies) {
    const fed = columns.find((c) => d.wires.some((w) => [w.a, w.b].some((e) => e.part === id) && [w.a, w.b].some((e) => e.part === c))) ?? plan.part;
    d = movePart(d, id, { x: d.parts.find((p) => p.id === fed)!.x, y: box(fed).height + GAP / 2 });
  }
  return d;
}
/** Room for the wires between two columns. */
const GAP = 220;

/** Every pair that has a page, in the catalog's order: by part, then board. */
export function wiringPairs(): WiringPair[] {
  const out: WiringPair[] = [];
  for (const part of PARTS()) for (const board of BOARDS()) if (wiringOf(part, board)) out.push({ part, board, slug: pairSlug(part.id, board.id) });
  return out;
}

// The Picture view's model (R182): where each part of a design is drawn, from
// above and at one scale, where each wire lands, and where the parts' terminal
// strips go. Pure: no DOM, no theme; the drawing and both exports read it.
//
// Units are millimetres, x to the right and y down, the picture's own origin at
// its top-left corner. A part's shape (src/parts/shapes.ts) is in its own frame,
// y up; `toPicture` turns a point of it into the picture's.
//
// A wire ends on the pin's real spot where the shape's data gives one
// (`pinSpots`); every other wired pin gets a pad on the part's terminal strip,
// a separate, labelled row under the part that is not on the part.

import type { Cable, Design, PlacedPart } from "../design/types";
import type { Lang } from "../i18n/lang";
import { pinLabelText } from "../i18n/partText";
import { PICTURE } from "../i18n/picture";
import { getPart } from "../parts/catalog";
import { shapeOf } from "../parts/shapeData";
import { PCB_ART } from "../parts/shapeData/pcbArt";
import { pinSpots, shapeBounds, type PartShape, type PcbArt } from "../parts/shapes";
import { resolvePins } from "../parts/types";
import { wireType, type WireType } from "../tables/pinTable";
import { partBox, textWidth } from "../ui/layout";

export type Point = { x: number; y: number };
export type Rect = { x: number; y: number; w: number; h: number };
export type Dir = [number, number];

/** Text sizes and spaces, mm. */
export const SIZES = {
  name: 3.4,
  nameGap: 1.8,
  label: 1.7,
  labelPad: 0.5,
  labelOff: 1.8,
  stripText: 2.3,
  stripHead: 2,
  stripPad: 2.6,
  stripRow: 4.2,
  stripRows: 6,
  stripInset: 2,
  stripGap: 4,
  card: { w: 34, h: 22 },
  gap: 10,
  margin: 12,
} as const;

/** A wired pin drawn on the part, with its label. */
export type PicPin = { pin: string; text: string; at: Point; out: Dir; label: Rect; labelDir: Dir };
/** A pad of a terminal strip. */
export type PicPad = {
  pin: string;
  text: string;
  at: Point;
  /** Where its label starts (or ends, when `right`). */
  textAt: Point;
  /** The column it is in, and whether the pad is at the column's right end, its label before it. */
  col: [number, number];
  right: boolean;
};

export type PicPart = {
  id: string;
  type: string;
  name: string;
  /** Where the part's body is: its shape's footprint from above, or its card. */
  body: Rect;
  /** The shape, and the corner of its frame the body's top-left shows: [minX, maxY]. Null: a plain card. */
  shape: PartShape | null;
  frame: [number, number];
  art: PcbArt | null;
  /** The part's name: centred on this point (its baseline), above the body; inside it for a card. */
  nameAt: Point;
  pins: PicPin[];
  strip: { rect: Rect; headAt: Point; pads: PicPad[] } | null;
  /** Everything the part takes up: body, name, labels and strip. No two parts' blocks overlap. */
  block: Rect;
};

export type PicEnd = { part: string; pin: string; at: Point; out: Dir; onStrip: boolean };
export type PicWire = { id: string; type: WireType; a: PicEnd; b: PicEnd; path: [Point, Point, Point, Point] };
export type PicCable = { id: string; cable: Cable; path: [Point, Point, Point, Point]; mid: Point };

export type Picture = {
  width: number;
  height: number;
  parts: PicPart[];
  wires: PicWire[];
  cables: PicCable[];
  /** The board artwork drawn, for its credit. */
  art: PcbArt[];
  /** Wire ends on a part's own pins, and on terminal strips. */
  real: number;
  onStrip: number;
  /** Parts drawn as plain cards. */
  cards: number;
};

/** A point of a part's shape frame in the picture. */
export function toPicture(p: PicPart, x: number, y: number): Point {
  return { x: p.body.x + (x - p.frame[0]), y: p.body.y + (p.frame[1] - y) };
}

const union = (a: Rect, b: Rect): Rect => {
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
};
const shift = (r: Rect, dx: number, dy: number): Rect => ({ x: r.x + dx, y: r.y + dy, w: r.w, h: r.h });
const move = (p: Point, dx: number, dy: number): Point => ({ x: p.x + dx, y: p.y + dy });

/** Whether two rectangles come within `gap` of each other. */
export function overlaps(a: Rect, b: Rect, gap = 0): boolean {
  return a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;
}

/** A pin label's box beside its pin, running away from it along `dir`. */
function labelRect(at: Point, dir: Dir, text: string): Rect {
  const long = textWidth(text, SIZES.label) + 2 * SIZES.labelPad;
  const thick = SIZES.label + 2 * SIZES.labelPad;
  const o = SIZES.labelOff;
  if (dir[0] === 0) return { x: at.x - thick / 2, y: dir[1] < 0 ? at.y - o - long : at.y + o, w: thick, h: long };
  return { x: dir[0] < 0 ? at.x - o - long : at.x + o, y: at.y - thick / 2, w: long, h: thick };
}

/** One part laid out with its body's top-left at (0, 0). */
function layOut(part: PlacedPart, wired: Set<string>, lang: Lang): PicPart {
  const def = getPart(part.type);
  const pins = def ? resolvePins(def, part.settings).filter((p) => !p.port) : [];
  const labelOf = (id: string) => {
    const p = pins.find((x) => x.id === id);
    return p ? pinLabelText(lang, p.label) : id;
  };
  // Wired pins in the def's order, then any the def no longer has.
  const order = [...pins.map((p) => p.id).filter((id) => wired.has(id)), ...[...wired].filter((id) => !pins.some((p) => p.id === id))];

  const shape = def ? shapeOf(part.type) : null;
  const nameW = textWidth(part.name, SIZES.name, true);
  let body: Rect, frame: [number, number] = [0, 0], nameAt: Point;
  let block: Rect;
  const real: PicPin[] = [];
  const loose: string[] = [];
  if (shape) {
    const [x0, y0, x1, y1] = shapeBounds(shape);
    body = { x: 0, y: 0, w: x1 - x0, h: y1 - y0 };
    frame = [x0, y1];
    block = body;
    const spots = pinSpots(shape);
    for (const id of order) {
      const s = spots.get(id);
      if (!s) {
        loose.push(id);
        continue;
      }
      const at = { x: s.x - x0, y: y1 - s.y };
      const out: Dir = [s.out[0], -s.out[1]];
      const labelDir: Dir = s.inner ? [-out[0], -out[1]] : out;
      const text = labelOf(id);
      const label = labelRect(at, labelDir, text);
      real.push({ pin: id, text, at, out, label, labelDir });
      block = union(block, label);
    }
    // The name goes above everything, labels too.
    nameAt = { x: body.w / 2, y: block.y - SIZES.nameGap };
    block = union(block, { x: body.w / 2 - nameW / 2, y: nameAt.y - SIZES.name, w: nameW, h: SIZES.name + 0.8 });
  } else {
    body = { x: 0, y: 0, w: Math.max(SIZES.card.w, nameW + 8), h: SIZES.card.h };
    nameAt = { x: body.w / 2, y: body.h / 2 };
    block = body;
    loose.push(...order);
  }

  let strip: PicPart["strip"] = null;
  if (loose.length) {
    const cols: string[][] = [];
    loose.forEach((id, i) => {
      if (i % SIZES.stripRows === 0) cols.push([]);
      cols[cols.length - 1].push(id);
    });
    const colW = cols.map((c) => SIZES.stripPad + 1.4 + Math.max(...c.map((id) => textWidth(labelOf(id), SIZES.stripText))) + 2.4);
    const headW = textWidth(PICTURE[lang].strip, SIZES.stripHead, true);
    const w = Math.max(colW.reduce((a, b) => a + b, 0), headW) + 2 * SIZES.stripInset;
    const rows = Math.min(loose.length, SIZES.stripRows);
    const h = SIZES.stripInset * 2 + SIZES.stripHead + 1.6 + rows * SIZES.stripRow;
    const rect = { x: body.w / 2 - w / 2, y: body.h + SIZES.stripGap, w, h };
    const pads: PicPad[] = [];
    let cx = rect.x + SIZES.stripInset;
    cols.forEach((c, ci) => {
      const col: [number, number] = [cx, cx + colW[ci] - 1];
      c.forEach((id, ri) => {
        const at = { x: cx + SIZES.stripPad / 2, y: rect.y + SIZES.stripInset + SIZES.stripHead + 1.6 + ri * SIZES.stripRow + SIZES.stripRow / 2 };
        pads.push({ pin: id, text: labelOf(id), at, textAt: { x: at.x + SIZES.stripPad / 2 + 1.4, y: at.y + SIZES.stripText * 0.36 }, col, right: false });
      });
      cx += colW[ci];
    });
    strip = { rect, headAt: { x: rect.x + SIZES.stripInset, y: rect.y + SIZES.stripInset + SIZES.stripHead * 0.8 }, pads };
    block = union(block, rect);
  }
  return {
    id: part.id,
    type: part.type,
    name: part.name,
    body,
    shape,
    frame,
    art: shape ? (PCB_ART[part.type] ?? null) : null,
    nameAt,
    pins: real,
    strip,
    block,
  };
}

function place(p: PicPart, dx: number, dy: number): PicPart {
  return {
    ...p,
    body: shift(p.body, dx, dy),
    nameAt: move(p.nameAt, dx, dy),
    pins: p.pins.map((x) => ({ ...x, at: move(x.at, dx, dy), label: shift(x.label, dx, dy) })),
    strip: p.strip && {
      rect: shift(p.strip.rect, dx, dy),
      headAt: move(p.strip.headAt, dx, dy),
      pads: p.strip.pads.map((x) => ({ ...x, at: move(x.at, dx, dy), textAt: move(x.textAt, dx, dy), col: [x.col[0] + dx, x.col[1] + dx] as [number, number] })),
    },
    block: shift(p.block, dx, dy),
  };
}

/** Parts whose tops are within this many diagram units are one row (as the presentation reads them). */
const ROW_BAND = 120;

/**
 * Where each block goes: at its place in the diagram, scaled, or else at the
 * free spot nearest it beside another block. Blocks are placed in the diagram's
 * reading order, so the first parts keep their places.
 */
function arrange(d: Design, laid: Map<string, PicPart>): Map<string, Point> {
  const parts = [...d.parts].sort((a, b) => Math.floor(a.y / ROW_BAND) - Math.floor(b.y / ROW_BAND) || a.x - b.x || (a.id < b.id ? -1 : 1));
  const boxes = new Map(parts.map((p) => [p.id, partBox(p)]));
  // One scale from the diagram to the picture: how much larger, typically, a part's block is than its box.
  const ratios = parts.map((p) => laid.get(p.id)!.block.w / Math.max(1, boxes.get(p.id)!.width)).sort((a, b) => a - b);
  const k = ratios.length ? Math.min(0.9, Math.max(0.25, ratios[Math.floor(ratios.length / 2)])) : 0.5;
  const placed: Rect[] = [];
  const at = new Map<string, Point>();
  const gap = SIZES.gap;
  for (const p of parts) {
    const b = laid.get(p.id)!.block;
    const box = boxes.get(p.id)!;
    const want = { x: (p.x + box.width / 2) * k - b.w / 2, y: (p.y + box.height / 2) * k - b.h / 2 };
    const free = (x: number, y: number) => !placed.some((r) => overlaps({ x, y, w: b.w, h: b.h }, r, gap));
    let best = free(want.x, want.y) ? want : null;
    if (!best) {
      let bestD = Infinity;
      for (const r of placed) {
        for (const c of [
          { x: r.x + r.w + gap, y: want.y },
          { x: r.x - gap - b.w, y: want.y },
          { x: want.x, y: r.y + r.h + gap },
          { x: want.x, y: r.y - gap - b.h },
          { x: r.x + r.w + gap, y: r.y },
          { x: r.x, y: r.y + r.h + gap },
        ]) {
          const dist = (c.x - want.x) ** 2 + (c.y - want.y) ** 2;
          if (dist < bestD && free(c.x, c.y)) {
            best = c;
            bestD = dist;
          }
        }
      }
    }
    // Right of everything is always free; the candidates above include it, so this is only a guard.
    if (!best) best = { x: Math.max(...placed.map((r) => r.x + r.w)) + gap, y: want.y };
    placed.push({ x: best.x, y: best.y, w: b.w, h: b.h });
    at.set(p.id, best);
  }
  return at;
}

/** The same pad at the right end of its column, its label before it. */
function mirror(pad: PicPad): PicPad {
  const x = pad.col[1] - SIZES.stripPad / 2;
  return { ...pad, at: { x, y: pad.at.y }, textAt: { x: x - SIZES.stripPad / 2 - 1.4, y: pad.textAt.y }, right: true };
}

/** A jumper wire's curve: out of each end along its way, sagging between. */
function jumper(a: Point, ao: Dir, b: Point, bo: Dir): [Point, Point, Point, Point] {
  const dist = Math.hypot(b.x - a.x, b.y - a.y);
  const reach = Math.min(30, Math.max(5, dist * 0.32));
  return [a, { x: a.x + ao[0] * reach, y: a.y + ao[1] * reach }, { x: b.x + bo[0] * reach, y: b.y + bo[1] * reach }, b];
}

/** Toward `to`, as a unit vector. */
function toward(from: Point, to: Point): Dir {
  const dx = to.x - from.x, dy = to.y - from.y;
  const n = Math.hypot(dx, dy) || 1;
  return [dx / n, dy / n];
}

/** Where the line from a rectangle's middle toward `to` leaves it. */
function edgeToward(r: Rect, to: Point): { at: Point; out: Dir } {
  const c = { x: r.x + r.w / 2, y: r.y + r.h / 2 };
  const dx = to.x - c.x, dy = to.y - c.y;
  if (Math.abs(dx) * r.h >= Math.abs(dy) * r.w) {
    const s = dx >= 0 ? 1 : -1;
    return { at: { x: c.x + (s * r.w) / 2, y: c.y }, out: [s, 0] };
  }
  const s = dy >= 0 ? 1 : -1;
  return { at: { x: c.x, y: c.y + (s * r.h) / 2 }, out: [0, s] };
}

/** The design as a picture of its parts, in `lang` (pin labels and the strips' widths). */
export function pictureModel(d: Design, lang: Lang = "en"): Picture {
  const wiredByPart = new Map<string, Set<string>>();
  for (const w of d.wires)
    for (const end of [w.a, w.b]) {
      if (!wiredByPart.has(end.part)) wiredByPart.set(end.part, new Set());
      wiredByPart.get(end.part)!.add(end.pin);
    }
  const laid = new Map(d.parts.map((p) => [p.id, layOut(p, wiredByPart.get(p.id) ?? new Set(), lang)]));
  const spots = arrange(d, laid);
  let parts = d.parts.map((p) => {
    const l = laid.get(p.id)!;
    const s = spots.get(p.id)!;
    return place(l, s.x - l.block.x, s.y - l.block.y);
  });

  // A strip whose wires mostly go right has its pads at the right of each column, their labels before them;
  // else at the left. Either way a wire leaves its pad without crossing the labels.
  const centre = new Map(parts.map((p) => [p.id, p.body.x + p.body.w / 2]));
  parts = parts.map((p) => {
    if (!p.strip) return p;
    const mid = p.strip.rect.x + p.strip.rect.w / 2;
    let pull = 0;
    for (const w of d.wires)
      for (const [mine, other] of [[w.a, w.b], [w.b, w.a]] as const)
        if (mine.part === p.id && p.strip.pads.some((x) => x.pin === mine.pin)) pull += (centre.get(other.part) ?? mid) - mid;
    if (pull >= 0) return { ...p, strip: { ...p.strip, pads: p.strip.pads.map((x) => mirror(x)) } };
    return p;
  });

  const byId = new Map(parts.map((p) => [p.id, p]));
  const endOf = (ref: { part: string; pin: string }): (Omit<PicEnd, "out"> & { out: Dir | null; right?: boolean }) | null => {
    const p = byId.get(ref.part);
    if (!p) return null;
    const real = p.pins.find((x) => x.pin === ref.pin);
    if (real) return { part: p.id, pin: ref.pin, at: real.at, out: real.out, onStrip: false };
    const pad = p.strip?.pads.find((x) => x.pin === ref.pin);
    return pad ? { part: p.id, pin: ref.pin, at: pad.at, out: null, onStrip: true, right: pad.right } : null;
  };
  // A wire leaves a pad on the pad's own side when its other end is that way, else straight for it.
  const padOut = (e: { at: Point; right?: boolean }, to: Point): Dir => {
    const side = e.right ? 1 : -1;
    return Math.sign(to.x - e.at.x) === side ? [side, 0] : toward(e.at, to);
  };
  const wires: PicWire[] = [];
  for (const w of d.wires) {
    const a = endOf(w.a), b = endOf(w.b);
    if (!a || !b) continue;
    const ao = a.out ?? padOut(a, b.at), bo = b.out ?? padOut(b, a.at);
    const end = (e: typeof a, out: Dir): PicEnd => ({ part: e.part, pin: e.pin, at: e.at, out, onStrip: e.onStrip });
    wires.push({ id: w.id, type: wireType(d, w), a: end(a, ao), b: end(b, bo), path: jumper(a.at, ao, b.at, bo) });
  }
  const cables: PicCable[] = [];
  for (const c of d.cables) {
    const pa = byId.get(c.a.part), pb = byId.get(c.b.part);
    if (!pa || !pb) continue;
    const ca = { x: pb.body.x + pb.body.w / 2, y: pb.body.y + pb.body.h / 2 };
    const cb = { x: pa.body.x + pa.body.w / 2, y: pa.body.y + pa.body.h / 2 };
    const ea = edgeToward(pa.body, ca), eb = edgeToward(pb.body, cb);
    const path = jumper(ea.at, ea.out, eb.at, eb.out);
    const mid = { x: (path[0].x + 3 * path[1].x + 3 * path[2].x + path[3].x) / 8, y: (path[0].y + 3 * path[1].y + 3 * path[2].y + path[3].y) / 8 };
    cables.push({ id: c.id, cable: c, path, mid });
  }

  // Shift everything so the picture starts at its margin.
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const grow = (x: number, y: number) => {
    x0 = Math.min(x0, x), y0 = Math.min(y0, y), x1 = Math.max(x1, x), y1 = Math.max(y1, y);
  };
  for (const p of parts) grow(p.block.x, p.block.y), grow(p.block.x + p.block.w, p.block.y + p.block.h);
  for (const w of [...wires, ...cables]) for (const q of w.path) grow(q.x, q.y);
  if (!parts.length) x0 = y0 = x1 = y1 = 0;
  const dx = SIZES.margin - x0, dy = SIZES.margin - y0;
  parts = parts.map((p) => place(p, dx, dy));
  const mv = (path: [Point, Point, Point, Point]) => path.map((q) => move(q, dx, dy)) as [Point, Point, Point, Point];
  const art = [...new Map(parts.flatMap((p) => (p.art ? [[p.art.work, p.art] as const] : []))).values()];
  return {
    width: x1 - x0 + 2 * SIZES.margin,
    height: y1 - y0 + 2 * SIZES.margin,
    parts,
    wires: wires.map((w) => ({ ...w, a: { ...w.a, at: move(w.a.at, dx, dy) }, b: { ...w.b, at: move(w.b.at, dx, dy) }, path: mv(w.path) })),
    cables: cables.map((c) => ({ ...c, path: mv(c.path), mid: move(c.mid, dx, dy) })),
    art,
    real: wires.reduce((n, w) => n + (w.a.onStrip ? 0 : 1) + (w.b.onStrip ? 0 : 1), 0),
    onStrip: wires.reduce((n, w) => n + (w.a.onStrip ? 1 : 0) + (w.b.onStrip ? 1 : 0), 0),
    cards: parts.filter((p) => !p.shape).length,
  };
}

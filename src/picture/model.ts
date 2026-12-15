// The Picture view's model (R182, R186): where each part of a design is drawn,
// from above and at one scale, where each of its pins can be reached, and the
// way each wire takes. Pure: no DOM, no theme; the editor and both exports
// read it.
//
// Units are millimetres, x to the right and y down. A part's shape
// (src/parts/shapes.ts) is in its own frame, y up; `toPicture` turns a point of
// it into the picture's.
//
// A pin is on its real spot where the shape's data gives one (`pinSpots`);
// every other pin is a pad of the part's pin list, a separate, labelled block
// beside the part that is not on the part. Nothing here ever guesses a place.
//
// The same model lays the design out on a breadboard (R187, `view`
// "breadboard"; breadboard.ts): a part that plugs in has its pins in holes,
// and each wire to such a pin is a jumper from a free hole of the pin's strip.

import type { Cable, Design, PlacedPart } from "../design/types";
import type { PictureSpot } from "../design/pictureSpot";
import type { Lang } from "../i18n/lang";
import { partText, pinLabelText } from "../i18n/partText";
import { PICTURE } from "../i18n/picture";
import { getPart } from "../parts/catalog";
import type { PortType } from "../parts/ports";
import { shapeOf } from "../parts/shapeData";
import { PCB_ART } from "../parts/shapeData/pcbArt";
import { pinSpots, shapeBounds, type PartShape, type PcbArt } from "../parts/shapes";
import { resolvePins, type PinDef } from "../parts/types";
import { wireType, type WireType } from "../tables/pinTable";
import { partBox, textWidth } from "../ui/layout";
import { BOARD, HOLES, holeAt, holeName, holeNear, plugIn, PLUGS, stripHoles, stripOf, stripRect, type Hole, type Placed } from "./breadboard";
import { quickLine, routePicture, type Line, type Port } from "./route";

/** Which drawing: the real parts as the maker laid them out, or on a breadboard (R187). Each keeps its own places. */
export type PictureView = "picture" | "breadboard";
const spotOf = (p: PlacedPart, view: PictureView) => (view === "breadboard" ? p.breadboard : p.picture);

export type Point = { x: number; y: number };
export type Rect = { x: number; y: number; w: number; h: number };
export type Dir = [number, number];

/** Pixels per millimetre at 100%: the exports' size, the screen's zoom of 1, and the router's unit. */
export const PX_PER_MM = 4;

/** Text sizes and spaces, mm. */
export const SIZES = {
  name: 3.6,
  nameH: 5.6,
  nameGap: 1.2,
  nameMax: 62,
  label: 1.7,
  labelH: 2.1,
  labelPad: 0.6,
  labelOff: 1.7,
  /** A list's text, its heading, a row, a pad, and the space inside its edge. */
  listText: 2.2,
  listHead: 1.8,
  listRow: 3.5,
  pad: 2,
  listInset: 1.4,
  listGap: 2.4,
  card: { w: 34, h: 18 },
  /** Between two parts: room for a few wires side by side. */
  gap: 12,
  margin: 8,
} as const;

/** Up to this many pins are one column of the list; more make two. */
const ONE_COLUMN = 5;
/** A list longer than this shows the pins in use and a button for the rest. */
export const LIST_MAX = 16;
/** A board this deep has room for its labels over the board, beside the pins. */
const ROOMY = 40;
/** Half a header's pitch: the way out between two pins of the row outside. */
const HALF_PITCH = 1.27;

/** A pin on the part itself. */
export type PicPin = {
  pin: string;
  text: string;
  at: Point;
  out: Dir;
  label: Rect;
  labelDir: Dir;
  wired: boolean;
  reserved: boolean;
  /** How a wire gets from the pin to open space: the pin first, the part's edge (or its label's end) last. */
  lead: Point[];
};
/** A pad of the pin list: a pin, or a socket a cable goes to. */
export type PicPad = {
  kind: "pin" | "port";
  pin: string;
  text: string;
  at: Point;
  textAt: Point;
  /** The whole row, for pointing at. */
  row: Rect;
  right: boolean;
  wired: boolean;
  reserved: boolean;
  portType?: PortType;
  lead: Point[];
};
export type PicList = {
  rect: Rect;
  headAt: Point;
  pads: PicPad[];
  /** The button that shows the rest of a long list, or folds it again. */
  more: { count: number; open: boolean; rect: Rect } | null;
};

export type PicPart = {
  id: string;
  type: string;
  name: string;
  /** The middle of the body, in millimetres (to the hundredth): where the part is. */
  centre: Point;
  turn: 0 | 1 | 2 | 3;
  /** Where the part's body is: its shape's footprint from above (turned), or its card. */
  body: Rect;
  /** The shape, its size before turning, and the corner of its frame the body's top-left shows: [minX, maxY]. Null: a plain card. */
  shape: PartShape | null;
  size: [number, number];
  frame: [number, number];
  art: PcbArt | null;
  /** The part's name plate, above everything else of it, and the name as it fits there. */
  plate: Rect;
  nameText: string;
  pins: PicPin[];
  list: PicList | null;
  /** What wires keep clear of. */
  walls: Rect[];
  /** Everything the part takes up, wired or not: body, plate, labels and list. Vizio's own layout never lets two meet. */
  block: Rect;
};

/** `hole`: on the breadboard, the hole of the pin's strip the jumper goes into (R187). */
export type PicEnd = { part: string; pin: string; at: Point; onList: boolean; hole?: string };
export type PicWire = {
  id: string; type: WireType; /** Which net of signals it is, counted from 0: wires that meet are one. */ net: number; a: PicEnd; b: PicEnd; points: Point[];
  /** On the breadboard, both pins are in one strip, which joins them: no jumper (R187). */
  strip?: boolean;
};
/** On the breadboard: a strip that joins pins the design keeps apart (R187). */
export type BreadJoin = { strip: string; rect: Rect; pins: { part: string; pin: string }[] };
export type Bread = {
  /** The parts in the holes. */
  plugged: string[];
  joins: BreadJoin[];
  /** Wire ends with no free hole left in their strip: they are drawn from the pin itself. */
  crowded: { part: string; pin: string }[];
};
export type PicCable = { id: string; cable: Cable; points: Point[]; mid: Point };

export type Picture = {
  view: PictureView;
  /** The breadboard's state, in that view. */
  breadboard: Bread | null;
  /** Where the picture is and how large, its margin included. */
  bounds: Rect;
  parts: PicPart[];
  wires: PicWire[];
  cables: PicCable[];
  /** The board artwork drawn, for its credit. */
  art: PcbArt[];
  /** Wire ends on a part's own pins, and on pin lists. */
  real: number;
  onList: number;
  /** Parts drawn as plain cards. */
  cards: number;
};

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

/** A point of a w × h box (y down), after `turn` quarter turns clockwise, in the turned box. */
function turnPoint({ x, y }: Point, w: number, h: number, turn: number): Point {
  return turn === 1 ? { x: h - y, y: x } : turn === 2 ? { x: w - x, y: h - y } : turn === 3 ? { x: y, y: w - x } : { x, y };
}
function turnDir([x, y]: Dir, turn: number): Dir {
  const d: Dir = turn === 1 ? [-y, x] : turn === 2 ? [-x, -y] : turn === 3 ? [y, -x] : [x, y];
  return [d[0] + 0, d[1] + 0];
}

/** A point of a part's shape frame in the picture. */
export function toPicture(p: PicPart, x: number, y: number): Point {
  const at = turnPoint({ x: x - p.frame[0], y: p.frame[1] - y }, p.size[0], p.size[1], p.turn);
  return move(at, p.body.x, p.body.y);
}

/** A pin label's box beside its pin, running away from it along `dir`. */
function labelRect(at: Point, dir: Dir, text: string): Rect {
  const long = textWidth(text, SIZES.label) + 2 * SIZES.labelPad;
  const t = SIZES.labelH, o = SIZES.labelOff;
  if (dir[0] === 0) return { x: at.x - t / 2, y: dir[1] < 0 ? at.y - o - long : at.y + o, w: t, h: long };
  return { x: dir[0] < 0 ? at.x - o - long : at.x + o, y: at.y - t / 2, w: long, h: t };
}

/** The point straight out of `at` along `dir` on the edge of `r` (or `at` itself when it is already outside). */
function toEdge(at: Point, dir: Dir, r: Rect): Point {
  if (dir[0] > 0) return { x: Math.max(at.x, r.x + r.w), y: at.y };
  if (dir[0] < 0) return { x: Math.min(at.x, r.x), y: at.y };
  if (dir[1] > 0) return { x: at.x, y: Math.max(at.y, r.y + r.h) };
  return { x: at.x, y: Math.min(at.y, r.y) };
}

/** A name that fits a plate: a very long one ends in an ellipsis (the whole of it is the plate's tooltip). */
function cut(name: string): string {
  if (textWidth(name, SIZES.name, true) <= SIZES.nameMax) return name;
  const chars = [...name];
  while (chars.length > 1 && textWidth(`${chars.join("")}…`, SIZES.name, true) > SIZES.nameMax) chars.pop();
  return `${chars.join("").trimEnd()}…`;
}

type Row = { kind: "pin" | "port"; id: string; text: string; side: PinDef["side"] | null; reserved: boolean; portType?: PortType };

/** The list's rows in columns: the sides the diagram puts the pins on, when that splits them about evenly. */
function columns(rows: Row[]): Row[][] {
  if (rows.length <= ONE_COLUMN) return [rows];
  const right = rows.filter((r) => r.side === "right" || r.side === "bottom");
  const left = rows.filter((r) => !right.includes(r));
  if (Math.abs(left.length - right.length) <= 2) return [left, right];
  const half = Math.ceil(rows.length / 2);
  return [rows.slice(0, half), rows.slice(half)];
}

type LayOpts = {
  wired: ReadonlySet<string>; ports: ReadonlySet<string>; lang: Lang; turn: 0 | 1 | 2 | 3; open: boolean; /** Wires mostly go right. */ right: boolean;
  /** A part that goes into a breadboard: labels over it, off the holes, and a board's name in its middle. */
  plug?: boolean;
};

/** One part laid out with the middle of its body at (0, 0). */
function layOut(part: PlacedPart, o: LayOpts): PicPart {
  const { lang, turn } = o;
  const def = getPart(part.type);
  const pins = def ? resolvePins(def, part.settings).filter((p) => !p.port) : [];
  const words = partText(lang, part.type);
  const known = new Set(pins.map((p) => p.id));
  const rows: Row[] = [
    ...pins.map((p): Row => ({ kind: "pin", id: p.id, text: pinLabelText(lang, p.label), side: p.side, reserved: p.kind === "reserved" })),
    // A wire to a pin the part no longer has still needs an end.
    ...[...o.wired].filter((id) => !known.has(id)).map((id): Row => ({ kind: "pin", id, text: id, side: null, reserved: false })),
    ...(def?.ports ?? []).map((p): Row => ({ kind: "port", id: p.id, text: words.port(p.id), side: null, reserved: false, portType: p.type })),
  ];

  const shape = def ? shapeOf(part.type) : null;
  const nameText = cut(part.name);
  const nameW = textWidth(nameText, SIZES.name, true) + 4;
  let size: [number, number], frame: [number, number] = [0, 0];
  if (shape) {
    const [x0, y0, x1, y1] = shapeBounds(shape);
    size = [x1 - x0, y1 - y0];
    frame = [x0, y1];
  } else size = [Math.max(SIZES.card.w, nameW), SIZES.card.h];
  const [bw, bh] = shape && turn % 2 ? [size[1], size[0]] : size;
  const body: Rect = { x: -bw / 2, y: -bh / 2, w: bw, h: bh };

  // The pins with a documented place.
  const spots = shape ? pinSpots(shape) : new Map<string, never>();
  const inPlace = rows.flatMap((r) => {
    const s = r.kind === "pin" ? spots.get(r.id) : undefined;
    if (!s) return [];
    const at = move(turnPoint({ x: s.x - frame[0], y: frame[1] - s.y }, size[0], size[1], turn), body.x, body.y);
    return [{ r, at, out: turnDir([s.out[0], -s.out[1]], turn), inner: !!s.inner }];
  });
  const behind = inPlace.filter((p) => p.inner);
  // Labels over the part where they cover no other pin and there is room; else outside it.
  const labelled = inPlace.map((p) => {
    const across = p.out[0] ? body.w : body.h;
    const paired = !p.inner && behind.some((q) => q.out[0] === p.out[0] && q.out[1] === p.out[1] && Math.hypot(q.at.x - p.at.x, q.at.y - p.at.y) < 6);
    const inward = o.plug || p.inner || (!paired && across >= ROOMY);
    const labelDir: Dir = inward ? [-p.out[0] + 0, -p.out[1] + 0] : p.out;
    return { ...p, inward, labelDir, label: labelRect(p.at, labelDir, p.r.text) };
  });
  // The wall round the body: a wired pin's label outside it counts, so no wire runs under one.
  let wall = body, reach = body;
  for (const p of labelled) {
    if (o.wired.has(p.r.id)) wall = union(wall, p.label);
    reach = union(reach, p.label);
  }
  const real = labelled.map((p): PicPin => {
    // The row behind goes out between two pins of the row in front.
    const from = p.inner ? { x: p.at.x + (p.out[0] ? p.out[0] * HALF_PITCH : HALF_PITCH), y: p.at.y + (p.out[1] ? p.out[1] * HALF_PITCH : HALF_PITCH) } : p.at;
    return {
      pin: p.r.id, text: p.r.text, at: p.at, out: p.out, label: p.label, labelDir: p.labelDir,
      wired: o.wired.has(p.r.id), reserved: p.r.reserved,
      lead: [p.at, ...(p.inner ? [from] : []), toEdge(from, p.out, wall)],
    };
  });

  let block = reach;
  const walls = [wall];
  const loose = rows.filter((r) => r.kind === "port" || !spots.has(r.id));
  const inUse = (r: Row) => (r.kind === "port" ? o.ports : o.wired).has(r.id);
  let list: PicList | null = null;
  if (loose.length) {
    const long = loose.length > LIST_MAX;
    const shown = long && !o.open ? loose.filter(inUse) : loose;
    const cols = columns(shown);
    const colW = cols.map((c) => SIZES.pad + 1 + Math.max(6, ...c.map((r) => textWidth(r.text, SIZES.listText, true) * 1.04)) + 1);
    const moreText = PICTURE[lang].more(loose.length - shown.length);
    const moreH = long ? SIZES.listRow + 0.6 : 0;
    const w = Math.max(colW.reduce((a, b) => a + b + 1.5, -1.5), textWidth(PICTURE[lang].list, SIZES.listHead, true), long ? textWidth(moreText, SIZES.listHead) + 3 : 0) + 2 * SIZES.listInset;
    const head = SIZES.listHead + 1.2;
    const h = 2 * SIZES.listInset + head + Math.max(...cols.map((c) => c.length)) * SIZES.listRow + moreH;
    // On a side no pin of the part goes out of: under it, else over it, else beside it.
    const free = (d: Dir) => !labelled.some((p) => p.out[0] === d[0] && p.out[1] === d[1]);
    const at: Point = free([0, 1])
      ? { x: -w / 2, y: reach.y + reach.h + SIZES.listGap }
      : free([0, -1])
        ? { x: -w / 2, y: reach.y - SIZES.listGap - h }
        : { x: reach.x + reach.w + SIZES.listGap, y: -h / 2 };
    const rect: Rect = { x: at.x, y: at.y, w, h };
    const pads: PicPad[] = [];
    cols.forEach((c, ci) => {
      const right = cols.length > 1 ? ci === 1 : o.right;
      const cw = cols.length > 1 ? colW[ci] : w - 2 * SIZES.listInset;
      const x = cols.length > 1 && ci === 1 ? rect.x + w - SIZES.listInset - cw : rect.x + SIZES.listInset;
      c.forEach((r, ri) => {
        const y = rect.y + SIZES.listInset + head + (ri + 0.5) * SIZES.listRow;
        const pad = { x: right ? x + cw - SIZES.pad / 2 : x + SIZES.pad / 2, y };
        pads.push({
          kind: r.kind, pin: r.id, text: r.text, reserved: r.reserved, portType: r.portType, right, wired: inUse(r),
          at: pad,
          textAt: { x: pad.x + (right ? -1 : 1) * (SIZES.pad / 2 + 0.9), y: y + SIZES.listText * 0.35 },
          row: { x, y: y - SIZES.listRow / 2, w: cw, h: SIZES.listRow },
          lead: [pad, { x: right ? rect.x + w : rect.x, y }],
        });
      });
    });
    list = {
      rect,
      headAt: { x: rect.x + SIZES.listInset, y: rect.y + SIZES.listInset + SIZES.listHead * 0.8 },
      pads,
      more: long ? { count: loose.length - shown.length, open: o.open, rect: { x: rect.x + SIZES.listInset, y: rect.y + h - SIZES.listInset - SIZES.listRow, w: w - 2 * SIZES.listInset, h: SIZES.listRow } } : null,
    };
    block = union(block, rect);
    walls.push(rect);
  }
  // The name goes over the part, to one side when wires come out of the top there. Every place it may take counts
  // as the part's, so its neighbours don't move when a wire is drawn.
  const ups = real.filter((p) => p.wired && p.out[1] < 0).map((p) => p.lead.at(-1)!.x);
  const side = Math.max(0, (Math.max(body.w, reach.w) - nameW) / 2);
  const through = (x: number) => ups.filter((u) => Math.abs(u - x) < nameW / 2 + 1.2).length;
  const nameX = [0, -side, side].sort((a, b) => through(a) - through(b))[0];
  // A board in a breadboard has holes all round it to keep clear: its name goes on it, between its rows of pins.
  const middle = o.plug && body.h >= 14;
  const plate: Rect = middle
    ? { x: -nameW / 2, y: -SIZES.nameH / 2, w: nameW, h: SIZES.nameH }
    : { x: nameX - nameW / 2, y: block.y - SIZES.nameGap - SIZES.nameH, w: nameW, h: SIZES.nameH };
  if (!middle) {
    block = union(block, { ...plate, x: -nameW / 2 });
    block = union(block, plate);
    walls.push(plate);
  }
  return {
    id: part.id, type: part.type, name: part.name, centre: { x: 0, y: 0 }, turn, body, shape, size, frame,
    art: shape ? (PCB_ART[part.type] ?? null) : null,
    plate, nameText, pins: real, list, walls, block,
  };
}

function place(p: PicPart, at: Point): PicPart {
  const { x, y } = at;
  const go = (q: Point) => move(q, x, y);
  return {
    ...p,
    centre: at,
    body: shift(p.body, x, y),
    plate: shift(p.plate, x, y),
    pins: p.pins.map((q) => ({ ...q, at: go(q.at), label: shift(q.label, x, y), lead: q.lead.map(go) })),
    list: p.list && {
      rect: shift(p.list.rect, x, y),
      headAt: go(p.list.headAt),
      pads: p.list.pads.map((q) => ({ ...q, at: go(q.at), textAt: go(q.textAt), row: shift(q.row, x, y), lead: q.lead.map(go) })),
      more: p.list.more && { ...p.list.more, rect: shift(p.list.more.rect, x, y) },
    },
    walls: p.walls.map((r) => shift(r, x, y)),
    block: shift(p.block, x, y),
  };
}

// ---------------------------------------------------------------------------
// Vizio's own layout

/** Parts whose tops are within this many diagram units are one row (as the presentation reads them). */
const ROW_BAND = 120;

type Item = { id: string; /** Its block, about its centre. */ block: Rect; /** The middle of its box in the diagram. */ from: Point };

const blockAt = (i: Item, at: Point): Rect => shift(i.block, at.x, at.y);

/** The free place nearest `want` for a block, beside one of those already placed. */
function nearestFree(i: Item, want: Point, placed: Rect[]): Point {
  const gap = SIZES.gap;
  const free = (at: Point) => !placed.some((r) => overlaps(blockAt(i, at), r, gap - 0.01));
  if (free(want)) return want;
  const b = i.block;
  const right = (r: Rect) => r.x + r.w + gap - b.x, left = (r: Rect) => r.x - gap - b.w - b.x;
  const below = (r: Rect) => r.y + r.h + gap - b.y, above = (r: Rect) => r.y - gap - b.h - b.y;
  const xs = [want.x, ...placed.flatMap((r) => [right(r), left(r), r.x - b.x])];
  const ys = [want.y, ...placed.flatMap((r) => [below(r), above(r), r.y - b.y])];
  // Every place beside one block, level with any other: near ones first, so the first free one is the answer.
  const spots = xs.flatMap((x) => ys.map((y) => ({ x: Math.ceil(x), y: Math.ceil(y) })));
  const far = (p: Point) => (p.x - want.x) ** 2 + (p.y - want.y) ** 2;
  let best: Point | null = null;
  for (const s of spots) if ((!best || far(s) < far(best)) && free(s)) best = s;
  // Right of everything is always free.
  return best ?? { x: Math.ceil(Math.max(...placed.map((r) => r.x + r.w)) + gap - b.x), y: want.y };
}

/** The canvas's usual shape, width to height, with the panel under it open: what a picture should fill. */
const WIDE = 2.2;

/** The places beside the blocks already there, and level with one edge or the middle of another. */
function besides(i: Item, placed: Rect[]): Point[] {
  const b = i.block, gap = SIZES.gap;
  const xs = placed.flatMap((r) => [r.x + r.w + gap - b.x, r.x - gap - b.w - b.x, r.x - b.x, r.x + (r.w - b.w) / 2 - b.x]).map(Math.ceil);
  const ys = placed.flatMap((r) => [r.y + r.h + gap - b.y, r.y - gap - b.h - b.y, r.y - b.y, r.y + (r.h - b.h) / 2 - b.y]).map(Math.ceil);
  return [...new Set(xs)].flatMap((x) => [...new Set(ys)].map((y) => ({ x, y })));
}

/** How good an arrangement is, lower better: the size of window it needs, and how long its wires are. */
function costOf(items: Item[], links: [string, string][], at: ReadonlyMap<string, Point>): number {
  const all = items.map((i) => blockAt(i, at.get(i.id)!)).reduce(union);
  let wires = 0;
  for (const [a, b] of links) wires += Math.hypot(at.get(a)!.x - at.get(b)!.x, at.get(a)!.y - at.get(b)!.y);
  return Math.max(all.w / WIDE, all.h) + 0.08 * (all.w / WIDE + all.h) + (0.6 * wires) / Math.max(1, links.length);
}

/** Slides everything up, then left, until the gaps hold: the order the maker made stays, the empty space goes. */
function settle(items: Item[], at: Map<string, Point>): void {
  for (const axis of ["y", "x"] as const) {
    const across = axis === "y" ? "x" : "y";
    const [len, wid] = axis === "y" ? (["h", "w"] as const) : (["w", "h"] as const);
    const order = [...items].sort((a, b) => blockAt(a, at.get(a.id)!)[axis] - blockAt(b, at.get(b.id)!)[axis]);
    const done: Rect[] = [];
    const start = Math.min(...order.map((i) => blockAt(i, at.get(i.id)!)[axis]));
    for (const i of order) {
      const p = at.get(i.id)!;
      const r = blockAt(i, p);
      let to = start;
      for (const q of done) if (q[across] < r[across] + r[wid] + SIZES.gap && r[across] < q[across] + q[wid] + SIZES.gap) to = Math.max(to, q[axis] + q[len] + SIZES.gap);
      const next = { ...p, [axis]: Math.ceil(p[axis] + Math.min(0, to - r[axis])) };
      at.set(i.id, next);
      done.push(blockAt(i, next));
    }
  }
}

/**
 * Where Vizio puts every part: as the diagram has them, drawn together until
 * only the gaps are left. The diagram's spacing suits its boxes, not the parts'
 * real sizes, so a few scales are tried and the arrangement kept whose picture
 * is small and whose wires are short.
 */
function arrange(items: Item[], links: [string, string][]): Map<string, Point> {
  let best: Map<string, Point> | null = null;
  let least = Infinity;
  for (const k of [0.12, 0.18, 0.25, 0.33, 0.42, 0.55, 0.7]) {
    const at = new Map<string, Point>();
    const placed: Rect[] = [];
    for (const i of items) {
      const p = nearestFree(i, { x: Math.round(i.from.x * k), y: Math.round(i.from.y * k) }, placed);
      at.set(i.id, p);
      placed.push(blockAt(i, p));
    }
    settle(items, at);
    const cost = costOf(items, links, at);
    if (cost < least - 0.5) {
      least = cost;
      best = at;
    }
  }
  return best ? improve(items, links, best) : new Map();
}

/** Past this many parts, moving each about to see is too slow; the arrangement stands as it is. */
const IMPROVE_MAX = 14;

/** Moves one part at a time to a free place beside another while that makes the picture clearly smaller or its wires shorter. */
function improve(items: Item[], links: [string, string][], start: Map<string, Point>, fixed: ReadonlySet<string> = new Set()): Map<string, Point> {
  if (items.length > IMPROVE_MAX) return start;
  const at = new Map(start);
  let cost = costOf(items, links, at);
  for (let round = 0; round < 4; round++) {
    let moved = false;
    for (const i of items) {
      if (fixed.has(i.id)) continue;
      const was = at.get(i.id)!;
      const rest = items.filter((q) => q !== i).map((q) => blockAt(q, at.get(q.id)!));
      let best = was, least = cost * 0.985;
      for (const p of besides(i, rest)) {
        at.set(i.id, p);
        const c = costOf(items, links, at);
        if (c < least && !rest.some((r) => overlaps(blockAt(i, p), r, SIZES.gap - 0.01))) {
          least = c;
          best = p;
        }
      }
      at.set(i.id, best);
      if (best !== was) {
        cost = least;
        moved = true;
      }
    }
    if (!moved) break;
  }
  return at;
}

/** Every part's place: the maker's, and for a part the maker hasn't placed, Vizio's. */
/** The diagram's reading order: rows from the top, left to right in a row. */
const readingOrder = (parts: PlacedPart[]) =>
  [...parts].sort((a, b) => Math.floor(a.y / ROW_BAND) - Math.floor(b.y / ROW_BAND) || a.x - b.x || (a.id < b.id ? -1 : 1));

function places(d: Design, laid: Map<string, PicPart>): Map<string, Point> {
  const parts = readingOrder(d.parts);
  const items = parts.map((p): Item => {
    const box = partBox(p);
    return { id: p.id, block: laid.get(p.id)!.block, from: { x: p.x + box.width / 2, y: p.y + box.height / 2 } };
  });
  const mine = new Map(d.parts.flatMap((p) => (p.picture ? [[p.id, { x: p.picture.x, y: p.picture.y }] as const] : [])));
  if (!mine.size) {
    if (!items.length) return new Map();
    return arrange(items, [...d.wires, ...d.cables].filter((l) => laid.has(l.a.part) && laid.has(l.b.part)).map((l) => [l.a.part, l.b.part]));
  }
  // A part added since: beside the one it is nearest to in the diagram.
  const at = new Map<string, Point>(mine);
  const byId = new Map(items.map((i) => [i.id, i]));
  const placed = [...mine].map(([id, p]) => blockAt(byId.get(id)!, p));
  for (const i of items) {
    if (at.has(i.id)) continue;
    const near = items.filter((q) => at.has(q.id)).sort((a, b) => Math.hypot(a.from.x - i.from.x, a.from.y - i.from.y) - Math.hypot(b.from.x - i.from.x, b.from.y - i.from.y))[0];
    const n = at.get(near.id)!;
    const p = nearestFree(i, { x: Math.round(n.x + (i.from.x - near.from.x) * 0.33), y: Math.round(n.y + (i.from.y - near.from.y) * 0.33) }, placed);
    at.set(i.id, p);
    placed.push(blockAt(i, p));
  }
  return at;
}

// ---------------------------------------------------------------------------

/**
 * Vizio's own breadboard layout (R187): the parts that plug in go in, in the
 * diagram's reading order; the rest lie round the board, placed as the
 * picture's own layout places parts. Once the maker has placed
 * anything, the places are the maker's, and a part added since lies below.
 */
function breadboardPlaces(d: Design, lay: (p: PlacedPart, turn: 0 | 1 | 2 | 3) => PicPart): Map<string, Placed> {
  const parts = readingOrder(d.parts);
  const mine = new Map(d.parts.flatMap((p) => (p.breadboard ? [[p.id, { at: { x: p.breadboard.x, y: p.breadboard.y }, turn: p.breadboard.turn ?? 0 }] as const] : [])));
  const item = (p: PlacedPart, turn: 0 | 1 | 2 | 3): Item => ({ id: p.id, block: lay(p, turn).block, from: { x: p.x, y: p.y } });
  if (mine.size) {
    const out = new Map<string, Placed>(mine);
    const placed = [BOARD, ...[...mine].map(([id, m]) => blockAt(item(d.parts.find((p) => p.id === id)!, m.turn), m.at))];
    for (const p of parts) {
      if (out.has(p.id)) continue;
      const i = item(p, 0);
      const at = nearestFree(i, { x: Math.round(BOARD.x + BOARD.w / 2), y: Math.ceil(BOARD.y + BOARD.h + SIZES.gap - i.block.y) }, placed);
      out.set(p.id, { at, turn: 0 });
      placed.push(blockAt(i, at));
    }
    return out;
  }
  const out = plugIn(
    parts
      .filter((p) => PLUGS.has(p.type))
      .map((p) => ({
        id: p.id,
        lay: (turn: 0 | 1 | 2 | 3) => {
          const q = lay(p, turn);
          // A pin without a documented place can't be put in a hole.
          return { body: q.body, block: q.block, pins: q.list?.pads.some((x) => x.kind === "pin") ? [] : q.pins.map((x) => x.at) };
        },
      })),
  );
  // The board with what is in it is one block that stays put; the rest go round it where the picture comes out
  // the canvas's shape and the wires short, as in the picture's own layout.
  const BOARD_ID = "\0breadboard";
  let held = BOARD;
  for (const [id, m] of out) held = union(held, blockAt(item(d.parts.find((p) => p.id === id)!, m.turn), m.at));
  const board: Item = { id: BOARD_ID, block: held, from: { x: 0, y: 0 } };
  const rest = parts.filter((p) => !out.has(p.id)).map((p) => item(p, 0));
  const on = (id: string) => (out.has(id) ? BOARD_ID : id);
  const links = [...d.wires, ...d.cables].map((l): [string, string] => [on(l.a.part), on(l.b.part)]).filter(([a, b]) => a !== b);
  const at = new Map<string, Point>([[BOARD_ID, { x: 0, y: 0 }]]);
  const placed: Item[] = [board];
  for (const i of rest) {
    const rects = placed.map((q) => blockAt(q, at.get(q.id)!));
    const mine = links.filter(([a, b]) => at.has(a) && at.has(b) || [a, b].includes(i.id) && at.has(a === i.id ? b : a));
    let best: Point | null = null, least = Infinity;
    for (const p of besides(i, rects)) {
      if (rects.some((r) => overlaps(blockAt(i, p), r, SIZES.gap - 0.01))) continue;
      at.set(i.id, p);
      const c = costOf([...placed, i], mine, at);
      if (c < least) [least, best] = [c, p];
    }
    at.set(i.id, best ?? nearestFree(i, { x: 0, y: Math.ceil(held.y + held.h + SIZES.gap - i.block.y) }, rects));
    placed.push(i);
  }
  for (const [id, p] of improve(placed, links, at, new Set([BOARD_ID]))) if (id !== BOARD_ID) out.set(id, { at: p, turn: 0 });
  return out;
}

const NONE: ReadonlySet<string> = new Set();
const cached = <T>(make: (d: Design, lang: Lang, open: ReadonlySet<string>, view: PictureView) => T) => {
  // A design is never changed in place, so what was worked out for one holds as long as it lives.
  const memo = new WeakMap<Design, Map<string, T>>();
  return (d: Design, lang: Lang = "en", open: ReadonlySet<string> = NONE, view: PictureView = "picture"): T => {
    let mine = memo.get(d);
    if (!mine) memo.set(d, (mine = new Map()));
    const key = `${view} ${lang} ${[...open].sort().join(" ")}`;
    if (!mine.has(key)) mine.set(key, make(d, lang, open, view));
    return mine.get(key)!;
  };
};

/** The design's parts in their places. `open`: the parts whose long pin list is unfolded. */
export const pictureParts = cached((d, lang, open, view): PicPart[] => {
  const wired = new Map<string, Set<string>>(), ports = new Map<string, Set<string>>();
  const note = (m: Map<string, Set<string>>, part: string, id: string) => m.set(part, (m.get(part) ?? new Set()).add(id));
  for (const w of d.wires) for (const e of [w.a, w.b]) note(wired, e.part, e.pin);
  for (const c of d.cables) for (const e of [c.a, c.b]) note(ports, e.part, e.port);
  const opts = (p: PlacedPart, right: boolean, unfold: boolean, turn: 0 | 1 | 2 | 3 = spotOf(p, view)?.turn ?? 0): LayOpts => ({
    wired: wired.get(p.id) ?? NONE, ports: ports.get(p.id) ?? NONE, lang, turn, open: unfold, right,
    plug: view === "breadboard" && PLUGS.has(p.type),
  });
  if (view === "breadboard") {
    const at = breadboardPlaces(d, (p, turn) => layOut(p, opts(p, true, false, turn)));
    return d.parts.map((p) => {
      const { at: centre, turn } = at.get(p.id)!;
      return place(layOut(p, opts(p, true, open.has(p.id), turn)), centre);
    });
  }
  // A list that is unfolded covers its neighbours for the moment; the layout doesn't follow it.
  const laid = new Map(d.parts.map((p) => [p.id, layOut(p, opts(p, true, false))]));
  const at = places(d, laid);
  // A one-column list has its pads on the side its wires go to.
  const pull = new Map<string, number>();
  for (const l of [...d.wires, ...d.cables])
    for (const [mine, other] of [[l.a, l.b], [l.b, l.a]])
      if (at.has(mine.part) && at.has(other.part)) pull.set(mine.part, (pull.get(mine.part) ?? 0) + at.get(other.part)!.x - at.get(mine.part)!.x);
  return d.parts.map((p) => {
    const right = (pull.get(p.id) ?? 0) >= 0;
    return place(right && !open.has(p.id) ? laid.get(p.id)! : layOut(p, opts(p, right, open.has(p.id))), at.get(p.id)!);
  });
});

/** Where every part is now, as the design keeps it (R186, R187): what a first edit of the layout writes down for all of them. */
export function pictureSpots(d: Design, lang: Lang, view: PictureView = "picture"): Map<string, PictureSpot> {
  return new Map(pictureParts(d, lang, NONE, view).map((p) => [p.id, { ...p.centre, ...(p.turn ? { turn: p.turn } : {}) }]));
}

/** Past this many wires and cables, finding each its own way is too slow to do again on every change. */
const ROUTED_MAX = 150;

/** The way a lead points, along x or y. */
const facing = (from: Point, to: Point): Dir =>
  Math.abs(to.x - from.x) >= Math.abs(to.y - from.y) ? [to.x >= from.x ? 1 : -1, 0] : [0, to.y >= from.y ? 1 : -1];

/** Where a cable's name goes: the middle of its longest level run, so the plate lies along the cable; else of its longest run. */
function nameSpot(points: Point[]): Point {
  let best = points[0], most = -1;
  for (let i = 1; i < points.length; i++) {
    const p = points[i - 1], q = points[i];
    const len = Math.abs(p.x - q.x) + Math.abs(p.y - q.y);
    const score = p.y === q.y ? len * 4 : len;
    if (score > most) {
      most = score;
      best = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
    }
  }
  return best;
}

/** The whole picture. `simple` takes the wires' cheap way, for a part being dragged. */
export function pictureModel(d: Design, lang: Lang = "en", opts: { open?: ReadonlySet<string>; simple?: boolean; view?: PictureView } = {}): Picture {
  const view = opts.view ?? "picture";
  const parts = pictureParts(d, lang, opts.open, view);
  const byId = new Map(parts.map((p) => [p.id, p]));
  type End = { part: string; pin: string; at: Point; onList: boolean; lead: Point[]; hole?: string };

  // Signals that meet at a pin are one net, and one colour.
  const boss = new Map<string, string>();
  const root = (k: string): string => {
    const up = boss.get(k) ?? k;
    return up === k ? k : root(up);
  };
  for (const w of d.wires) {
    const [a, b] = [root(`${w.a.part}\0${w.a.pin}`), root(`${w.b.part}\0${w.b.pin}`)];
    if (a !== b) boss.set(a, b);
  }

  // R187: the parts in the breadboard, each of their pins' holes, and what the strips join.
  const inHole = new Map<string, Hole>();
  let bread: Bread | null = null;
  const taken = new Set<string>();
  if (view === "breadboard") {
    const plugged: string[] = [];
    for (const p of parts) {
      if (!PLUGS.has(p.type) || !p.pins.length || p.list?.pads.some((x) => x.kind === "pin")) continue;
      const holes = p.pins.map((q) => holeNear(q.at));
      if (holes.some((h) => !h)) continue;
      plugged.push(p.id);
      p.pins.forEach((q, i) => inHole.set(`${p.id}\0${q.pin}`, holes[i]!));
    }
    for (const h of inHole.values()) taken.add(holeName(h));
    // A hole under a part can't take a jumper.
    const under = parts.map((p) => p.body);
    for (const h of HOLES) {
      const at = holeAt(h);
      if (under.some((r) => at.x > r.x + 0.3 && at.x < r.x + r.w - 0.3 && at.y > r.y + 0.3 && at.y < r.y + r.h - 0.3)) taken.add(holeName(h));
    }
    const strips = new Map<string, string[]>();
    for (const [k, h] of inHole) strips.set(stripOf(h), [...(strips.get(stripOf(h)) ?? []), k]);
    const joins = [...strips]
      .filter(([, keys]) => new Set(keys.map(root)).size > 1)
      .map(([strip, keys]): BreadJoin => ({ strip, rect: stripRect(strip), pins: keys.map((k) => ({ part: k.split("\0")[0], pin: k.split("\0")[1] })) }));
    bread = { plugged, joins, crowded: [] };
  }
  /** A jumper's end at the free hole of a plugged pin's strip nearest the pin, leading away from the part. */
  const holeEnd = (part: string, pin: string, h: Hole): End => {
    const p = byId.get(part)!;
    const at0 = holeAt(h);
    const free = stripHoles(stripOf(h))
      .filter((x) => !taken.has(holeName(x)))
      .sort((a, b) => Math.abs(holeAt(a).y - at0.y) - Math.abs(holeAt(b).y - at0.y))[0];
    if (!free) bread!.crowded.push({ part, pin });
    else taken.add(holeName(free));
    const at = free ? holeAt(free) : p.pins.find((q) => q.pin === pin)!.at;
    const dir = at.y < p.centre.y ? -1 : 1;
    return { part, pin, at, onList: false, lead: [at, { x: at.x, y: at.y + dir * 1.3 }], hole: free ? holeName(free) : undefined };
  };
  const endOf = (kind: "pin" | "port", part: string, pin: string): End | null => {
    const h = kind === "pin" ? inHole.get(`${part}\0${pin}`) : undefined;
    if (h) return holeEnd(part, pin, h);
    const p = byId.get(part);
    const spot = kind === "pin" ? p?.pins.find((x) => x.pin === pin) : undefined;
    if (spot) return { part, pin, at: spot.at, onList: false, lead: spot.lead };
    const pad = p?.list?.pads.find((x) => x.kind === kind && x.pin === pin);
    return pad ? { part, pin, at: pad.at, onList: true, lead: pad.lead } : null;
  };

  const lines: Line[] = [];
  const ends = new Map<string, [End, End]>();
  const add = (id: string, kind: "pin" | "port", a: End | null, b: End | null) => {
    if (!a || !b) return;
    ends.set(id, [a, b]);
    const way = (e: End): Port => {
      const [from, to] = e.lead.slice(-2);
      const [dx, dy] = facing(from, to);
      return { x: to.x, y: to.y, dx, dy, key: `${kind}\0${e.part}\0${e.pin}` };
    };
    lines.push({ id, a: way(a), b: way(b), thick: kind === "port" });
  };
  // Two pins in one strip are joined by it: no jumper.
  const inStrip = new Set<string>();
  for (const w of d.wires) {
    const [ha, hb] = [inHole.get(`${w.a.part}\0${w.a.pin}`), inHole.get(`${w.b.part}\0${w.b.pin}`)];
    if (ha && hb && stripOf(ha) === stripOf(hb)) inStrip.add(w.id);
    else add(w.id, "pin", endOf("pin", w.a.part, w.a.pin), endOf("pin", w.b.part, w.b.pin));
  }
  for (const c of d.cables) add(c.id, "port", endOf("port", c.a.part, c.a.port), endOf("port", c.b.part, c.b.port));
  const walls = parts.flatMap((p) => p.walls).map((r) => ({ x0: r.x, y0: r.y, x1: r.x + r.w, y1: r.y + r.h }));
  const routes = opts.simple || lines.length > ROUTED_MAX ? new Map(lines.map((l) => [l.id, quickLine(l)])) : routePicture(lines, walls);
  const pointsOf = (id: string): Point[] => {
    const [a, b] = ends.get(id)!;
    return [...a.lead.slice(0, -1), ...routes.get(id)!, ...b.lead.slice(0, -1).reverse()];
  };

  const nets = new Map<string, number>();
  const pinAt = (part: string, pin: string): End | null => {
    const q = byId.get(part)?.pins.find((x) => x.pin === pin);
    return q ? { part, pin, at: q.at, onList: false, lead: [q.at] } : null;
  };
  const wires = d.wires.flatMap((w): PicWire[] => {
    const strip = inStrip.has(w.id);
    const e = strip ? ([pinAt(w.a.part, w.a.pin)!, pinAt(w.b.part, w.b.pin)!] as const) : ends.get(w.id);
    if (!e) return [];
    const type = wireType(d, w);
    const net = root(`${w.a.part}\0${w.a.pin}`);
    if (type === "signal" && !nets.has(net)) nets.set(net, nets.size);
    const end = ({ part, pin, at, onList, hole }: End): PicEnd => ({ part, pin, at, onList, ...(hole ? { hole } : {}) });
    return [{ id: w.id, type, net: nets.get(net) ?? 0, a: end(e[0]), b: end(e[1]), points: strip ? [e[0].at, e[1].at] : pointsOf(w.id), ...(strip ? { strip } : {}) }];
  });
  const cables = d.cables.flatMap((c): PicCable[] => {
    if (!ends.has(c.id)) return [];
    const points = pointsOf(c.id);
    return [{ id: c.id, cable: c, points, mid: nameSpot(points) }];
  });

  let all: Rect | null = bread ? BOARD : null;
  for (const p of parts) all = all ? union(all, p.block) : p.block;
  for (const l of [...wires, ...cables]) for (const q of l.points) all = all ? union(all, { ...q, w: 0, h: 0 }) : null;
  const m = SIZES.margin;
  const bounds = all ? { x: all.x - m, y: all.y - m, w: all.w + 2 * m, h: all.h + 2 * m } : { x: 0, y: 0, w: 2 * m, h: 2 * m };
  const count = (onList: boolean) => wires.reduce((n, w) => n + +(w.a.onList === onList) + +(w.b.onList === onList), 0);
  return {
    view, breadboard: bread, bounds, parts, wires, cables,
    art: [...new Map(parts.flatMap((p) => (p.art ? [[p.art.work, p.art] as const] : []))).values()],
    real: count(false),
    onList: count(true),
    cards: parts.filter((p) => !p.shape).length,
  };
}

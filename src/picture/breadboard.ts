// The breadboard in the Picture view (R187): a common 830-point solderless
// breadboard, in millimetres, with the hole a1 at (0, 0). Its size, rows and
// rails are a look of the common kind, not a figure of any one product. What
// counts is what any such board does: the five holes a–e of a column are one
// strip, f–j another, and the centre gap keeps them apart.
//
// A part plugs in only when it is one of PLUGS and every one of its pins sits
// over a hole; those pins' places come from the makers' documents (the
// header's `pinIds`, R182), so a part whose pin order no document gives never
// goes in, and lies beside the board with its pin list as in the picture.

import type { Point, Rect } from "./model";

/** A hole's pitch, mm: the 0.1 inch of the headers. */
export const PITCH = 2.54;
const P = PITCH;
export const COLUMNS = 63;
/** Rows a–j, in pitches down from row a; the centre gap is three pitches wide. */
const ROW_Y = [0, 1, 2, 3, 4, 7, 8, 9, 10, 11] as const;
export const ROW_NAMES = "abcdefghij";
/** The four power rails, in pitches down from row a: which is the minus one is a look (red +, blue −). */
export const RAILS = [
  { y: -4.5, sign: "-" },
  { y: -3.5, sign: "+" },
  { y: 14.5, sign: "+" },
  { y: 15.5, sign: "-" },
] as const;
/** The board itself. */
export const BOARD: Rect = { x: -2.5 * P, y: -6.2 * P, w: (COLUMNS - 1 + 5) * P, h: 23.4 * P };
/** A pin this far from a hole's middle is still in it, mm: the DevKitC's two rows are 25.34 mm apart, not 25.4. */
const IN_HOLE = 0.45;

/**
 * The parts that go into a breadboard: 2.54 mm headers (on the Picos, through
 * holes for them) that a maker fits pointing down, with every pin's place
 * documented. Not the Uno or Mega (sockets on top), the Pis (a header for
 * sockets), motors, supplies, the L298N or the PCA9685 (screw terminals and
 * servo rows), or the OLED (its pin order differs between makers).
 */
export const PLUGS: ReadonlySet<string> = new Set([
  "arduino-nano",
  "pi-pico-2",
  "pi-pico-w",
  "esp32-devkitc",
  "esp32-s3-devkitc-1",
  "esp32-c3-devkitm-1",
  "hc-sr04",
  "tb6612fng",
  "drv8833",
  "bme280",
  "vl53l0x",
  "level-shifter-bss138",
]);

export type Hole = { col: number; row: number };
export const holeAt = ({ col, row }: Hole): Point => ({ x: (col - 1) * P, y: ROW_Y[row] * P });
export const holeName = ({ col, row }: Hole) => `${ROW_NAMES[row]}${col}`;
/** The strip a hole is in: its column and its half. */
export const stripOf = ({ col, row }: Hole) => `${col}${row < 5 ? "a" : "f"}`;
/** The five holes of a strip, in order from the centre gap outwards. */
export const stripHoles = (strip: string): Hole[] => {
  const col = parseInt(strip, 10);
  return (strip.endsWith("a") ? [4, 3, 2, 1, 0] : [5, 6, 7, 8, 9]).map((row) => ({ col, row }));
};
/** The rectangle round a strip's five holes. */
export function stripRect(strip: string): Rect {
  const [first, last] = [stripHoles(strip)[0], stripHoles(strip)[4]].map(holeAt);
  const h = P * 0.42;
  return { x: first.x - h, y: Math.min(first.y, last.y) - h, w: 2 * h, h: Math.abs(last.y - first.y) + 2 * h };
}

/** The hole a point is over, if any. */
export function holeNear(p: Point): Hole | null {
  const col = Math.round(p.x / P) + 1;
  const y = Math.round(p.y / P);
  const row = ROW_Y.indexOf(y as (typeof ROW_Y)[number]);
  if (col < 1 || col > COLUMNS || row < 0) return null;
  return Math.abs((col - 1) * P - p.x) <= IN_HOLE && Math.abs(y * P - p.y) <= IN_HOLE ? { col, row } : null;
}

/** Every hole of the board's main field. */
export const HOLES: readonly Hole[] = Array.from({ length: COLUMNS }, (_, c) => ROW_Y.map((_, row) => ({ col: c + 1, row }))).flat();

/** The rails' holes: groups of five with a gap between, as most such boards have them. */
export function railHoles(): Point[] {
  const out: Point[] = [];
  for (const r of RAILS) for (let c = 3; c <= COLUMNS - 1; c++) if ((c - 3) % 6 !== 5) out.push({ x: (c - 1) * P, y: r.y * P });
  return out;
}

// ---------------------------------------------------------------------------
// How a part lies in the holes

/** One or two straight rows of pins on the 2.54 mm grid, the rows level: what goes into a breadboard. */
export function rowsOf(pins: Point[]): number[] | null {
  if (!pins.length) return null;
  const ys: number[] = [];
  for (const p of pins) if (!ys.some((y) => Math.abs(y - p.y) < IN_HOLE)) ys.push(p.y);
  ys.sort((a, b) => a - b);
  const onGrid = (d: number) => Math.abs(d / P - Math.round(d / P)) * P <= IN_HOLE;
  if (ys.length > 2 || !pins.every((p) => onGrid(p.x - pins[0].x))) return null;
  if (ys.length === 2) {
    const s = Math.round((ys[1] - ys[0]) / P);
    // Across the centre gap: from row e to f is three pitches, from a to j eleven.
    if (!onGrid(ys[1] - ys[0]) || s < 3 || s > 11) return null;
  }
  return ys;
}

/**
 * The rows a part across the gap goes in, as indexes of ROW_Y: as many free
 * holes outside it on each side as can be, the same on both where they can be.
 */
export function straddleRows(pitches: number): [number, number] | null {
  let best: [number, number] | null = null, score = -1;
  for (let top = 0; top <= 4; top++) {
    const bottom = ROW_Y.indexOf((top + pitches) as (typeof ROW_Y)[number]);
    if (bottom < 5) continue;
    const s = Math.min(top, 9 - bottom) * 100 + top + (9 - bottom);
    if (s > score) [best, score] = [[top, bottom], s];
  }
  return best;
}

export type Laid = {
  /** About the part's middle. */
  body: Rect;
  block: Rect;
  pins: Point[];
};
export type Candidate = { id: string; lay(turn: 0 | 1 | 2 | 3): Laid };
export type Placed = { at: Point; turn: 0 | 1 | 2 | 3 };

/**
 * Vizio's own way of plugging parts in, left to right in the order given: a
 * part with two rows across the gap; one with a single row in row a with its
 * body over the top edge, or in row j with it under the bottom one, whichever
 * half has more room. A part that doesn't fit stays out.
 */
export function plugIn(cands: Candidate[]): Map<string, Placed> {
  const out = new Map<string, Placed>();
  const start = -1.5 * P, end = (COLUMNS - 1 + 1.5) * P, gap = P;
  let top = start, bottom = start;
  for (const c of cands) {
    const turns = ([0, 1, 2, 3] as const).map((turn) => ({ turn, laid: c.lay(turn) })).map((t) => ({ ...t, rows: rowsOf(t.laid.pins) }));
    const across = turns.find((t) => t.rows?.length === 2);
    let choice: { turn: 0 | 1 | 2 | 3; laid: Laid; row: number; y: number; halves: ("top" | "bottom")[] } | null = null;
    if (across) {
      const ys = across.rows!;
      const rows = straddleRows(Math.round((ys[1] - ys[0]) / P));
      if (rows) choice = { turn: across.turn, laid: across.laid, row: rows[0], y: ys[0], halves: ["top", "bottom"] };
    } else {
      const half = top <= bottom ? "top" : "bottom";
      // Its body away from the holes: over the top edge, or under the bottom one.
      const t = turns.find((x) => x.rows?.length === 1 && (half === "top" ? x.rows[0] > 0 : x.rows[0] < 0));
      if (t) choice = { turn: t.turn, laid: t.laid, row: half === "top" ? 0 : 9, y: t.rows![0], halves: [half] };
    }
    if (!choice) continue;
    const { laid } = choice;
    const cursor = Math.max(...choice.halves.map((h) => (h === "top" ? top : bottom)));
    const left = Math.min(...laid.pins.map((p) => p.x));
    // The first column where the part's block clears what is already in.
    const col = Math.max(1, Math.ceil((cursor - laid.block.x + left) / P - 1e-6) + 1);
    const at = { x: (col - 1) * P - left, y: ROW_Y[choice.row] * P - choice.y };
    const right = Math.max(...laid.pins.map((p) => p.x));
    if (at.x + right > (COLUMNS - 1) * P + IN_HOLE || at.x + laid.block.x + laid.block.w > end + 8 * P) continue;
    out.set(c.id, { at, turn: choice.turn });
    const edge = at.x + laid.block.x + laid.block.w + gap;
    for (const h of choice.halves) if (h === "top") top = edge; else bottom = edge;
  }
  return out;
}

/** Where a part dragged to `centre` goes: in the holes when its pins come within half a pitch of them, else where it was left. */
export function snapToHoles(centre: Point, pins: Point[]): Point {
  if (!pins.length) return centre;
  const first = { x: centre.x + pins[0].x, y: centre.y + pins[0].y };
  const hole = holeNear({ x: Math.round(first.x / P) * P, y: Math.round(first.y / P) * P });
  if (!hole) return centre;
  const h = holeAt(hole);
  const at = { x: h.x - pins[0].x, y: h.y - pins[0].y };
  if (Math.hypot(at.x - centre.x, at.y - centre.y) > P * 0.75) return centre;
  return pins.every((p) => holeNear({ x: at.x + p.x, y: at.y + p.y })) ? at : centre;
}

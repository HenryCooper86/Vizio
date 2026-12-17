// The Picture view's running parts (R214), as data: what each part's screen
// shows in its own pixels, which of its LEDs are lit and how brightly, where a
// servo's horn turns, which shaft spins. Pure, from the part's shape and the
// console's `SimVisual`, so the drawing (PartLive.tsx) only spells it and the
// tests can read it. Nothing here guesses a pin: an LED is lit only by the pin
// its shape names (`led.pin`), and one with no pin stays dark.

import type { Feature, PartShape } from "../parts/shapes";
import { boardLedLevel, matrixDots } from "../bench/lit";
import { FONT_8X8, fontCodes } from "../sim/devices/screenMath";
import { oledScreen } from "../sim/oledScreens";
import type { SimVisual } from "../sim/types";
import { LED } from "./finishes";

type Screen = Extract<Feature, { kind: "screen" }>;
type Cyl = Extract<Feature, { kind: "cylinder" }>;

/** A key that changes when what a visual shows does: a colour screen's picture by its version, so its pixels are never made text. */
export function liveKey(v: SimVisual | undefined): string {
  if (!v) return "";
  if (v.kind === "screen") return `screen:${v.width}x${v.height}:${v.version}:${v.light}:${v.round}`;
  // The e-paper's ink changes only as a refresh ends, which counts it (src/sim/devices/epaper.ts).
  if (v.kind === "epaper") return `epaper:${v.cols}x${v.ink.length}:${v.refreshes}:${v.busy}`;
  return JSON.stringify(v);
}

/** The part's screens with their index among its features, left to right (a backpack's two glasses hold its digits in that order). */
export function screensOf(shape: PartShape): { f: Screen; i: number }[] {
  return shape.features
    .map((f, i) => ({ f, i }))
    .filter((x): x is { f: Screen; i: number } => x.f.kind === "screen")
    .sort((a, b) => a.f.x - b.f.x || b.f.y - a.f.y);
}

// ---- text screens

/** A run of lit pixels on one row: its first column, row and length, in the panel's pixels. */
export type Run = [x: number, y: number, n: number];

/** Lit pixels as runs along each row, from a test of every pixel: few shapes for a whole glass. */
function runsOf(w: number, h: number, lit: (x: number, y: number) => boolean): Run[] {
  const out: Run[] = [];
  for (let y = 0; y < h; y++) {
    let start = -1;
    for (let x = 0; x <= w; x++) {
      const on = x < w && lit(x, y);
      if (on && start < 0) start = x;
      else if (!on && start >= 0) {
        out.push([start, y, x - start]);
        start = -1;
      }
    }
  }
  return out;
}

/** A glyph's dot of MicroPython's 8x8 font (the one `framebuf.text` draws), column `col` from the left and `row` from the top. */
export const fontDot = (code: number, col: number, row: number): boolean => (((FONT_8X8[(code - 32) * 8 + col] ?? 0) >> row) & 1) === 1;

/**
 * An OLED's lit pixels for the console's lines: the screen is cells of 8 x 16
 * pixels (src/sim/oledScreens.ts), each character MicroPython's 8x8 glyph in
 * the middle of its cell's height, as a library's 8-pixel font with the
 * console's 16-pixel rows draws it.
 */
export function oledRuns(lines: readonly string[], type: string, columns?: number, rows?: number): { w: number; h: number; runs: Run[] } {
  const s = oledScreen(type);
  const cols = columns ?? s.columns, rws = rows ?? s.rows;
  const codes = lines.slice(0, rws).map((l) => fontCodes(l).slice(0, cols));
  const lit = (x: number, y: number) => {
    const line = codes[Math.floor(y / 16)];
    const row = (y % 16) - 4;
    if (!line || row < 0 || row > 7) return false;
    const ch = line[Math.floor(x / 8)];
    return ch !== undefined && fontDot(ch, x % 8, row);
  };
  return { w: s.width, h: s.height, runs: runsOf(s.width, s.height, lit) };
}

/** The LCD 1602's 16 x 2 character cells of 5 x 8 dots. */
export const LCD = { columns: 16, rows: 2, dotsX: 5, dotsY: 8 } as const;

/**
 * The LCD's lit dots for its two lines, as [cell column, cell row, dot x, dot y].
 * Vizio has no copy of the HD44780's own character set, so each character is
 * MicroPython's 8x8 glyph squeezed into the cell: the columns its ink spans,
 * sampled to five, and its eight rows.
 */
export function lcdDots(lines: readonly string[]): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  lines.slice(0, LCD.rows).forEach((line, r) => {
    fontCodes(line).slice(0, LCD.columns).forEach((code, c) => {
      const cols = [...Array(8).keys()].filter((col) => (FONT_8X8[(code - 32) * 8 + col] ?? 0) !== 0);
      if (!cols.length) return;
      const a = cols[0], b = cols[cols.length - 1];
      for (let dx = 0; dx < LCD.dotsX; dx++) {
        const col = Math.round(a + ((b - a) * dx) / (LCD.dotsX - 1));
        for (let dy = 0; dy < LCD.dotsY; dy++) if (fontDot(code, col, dy)) out.push([c, r, dx, dy]);
      }
    });
  });
  return out;
}

/** A line of text in the 8x8 font from `x`, `y` (panel pixels) as runs, for the HDMI display's lines over its bars. */
export function textRuns(text: string, x: number, y: number, max: number): Run[] {
  const codes = fontCodes(text).slice(0, max);
  return runsOf(codes.length * 8, 8, (px, py) => fontDot(codes[Math.floor(px / 8)], px % 8, py)).map(([rx, ry, n]) => [rx + x, ry + y, n]);
}

/** Runs as one path: each pixel `fill` of its pitch, so the gaps between them show the panel's own grid. */
export function runsPath(runs: readonly Run[], pitchX: number, pitchY: number, fill = 0.84): string {
  const gx = (pitchX * (1 - fill)) / 2, gy = (pitchY * (1 - fill)) / 2;
  const r = (v: number) => Math.round(v * 1000) / 1000;
  return runs
    .map(([x, y, n]) => `M${r(x * pitchX + gx)} ${r(y * pitchY + gy)}h${r(n * pitchX - 2 * gx)}v${r(pitchY - 2 * gy)}h${r(-(n * pitchX - 2 * gx))}Z`)
    .join("");
}

/**
 * The e-paper's ink as runs along each row, one list per quarter shade: cells
 * of the same shade side by side are one run, so the glass is a few paths of
 * few segments.
 */
export function inkRuns(ink: readonly number[], cols: number): Map<number, Run[]> {
  const out = new Map<number, Run[]>();
  const rows = Math.floor(ink.length / cols);
  for (let y = 0; y < rows; y++) {
    let start = 0, shade = -1;
    for (let x = 0; x <= cols; x++) {
      const q = x < cols ? Math.round(ink[y * cols + x] * 4) / 4 : -1;
      if (q === shade) continue;
      if (shade > 0) {
        const list = out.get(shade) ?? [];
        list.push([start, y, x - start]);
        out.set(shade, list);
      }
      start = x;
      shade = q;
    }
  }
  return out;
}

/** The MAX7219 matrix's 64 LEDs, top row first: lit or not (R177's reading of the visual). */
export const matrixLit = (v: SimVisual | undefined): boolean[] => matrixDots(v);

/** A segment display's cells shared out over its glasses, left to right (a backpack's two glasses take two digits each). */
export function digitsPerScreen(cells: readonly number[], screens: number): number[][] {
  if (screens <= 1) return [cells.slice()];
  const per = Math.ceil(cells.length / screens);
  return Array.from({ length: screens }, (_, i) => cells.slice(i * per, (i + 1) * per));
}

// ---- lights

/** An LED of the part, lit: where it is (shape frame), how big, its colour and level 0..1. */
export type LitLed = { index: number; x: number; y: number; size: number; round: boolean; colour: string; level: number };

const rgbHex = ([r, g, b]: readonly number[]) => `#${[r, g, b].map((c) => Math.max(0, Math.min(255, Math.round(c))).toString(16).padStart(2, "0")).join("")}`;

/**
 * The part's LEDs that are lit now. A board's follow the pins its shape names
 * (`boardLedLevel`: a pin's level or duty, or its power); a module's power LED
 * is lit while the module is simulated; the LED part by its brightness; an
 * addressable strip's or ring's by their colours in order; a relay module's
 * LED that has no pin of its own (its coil's indicator) while the relay is on.
 * Every other LED stays dark.
 */
export function litLeds(type: string, shape: PartShape, v: SimVisual | undefined): LitLed[] {
  if (!v || v.kind === "none") return [];
  const out: LitLed[] = [];
  let pixel = 0;
  shape.features.forEach((f, index) => {
    if (f.kind !== "led") return;
    const at = { index, x: f.x, y: f.y, size: f.size, round: !!f.round };
    const lit = (level: number, colour = LED[f.colour]) => level > 0 && out.push({ ...at, colour, level: Math.min(1, level) });
    if (v.kind === "pixels" && f.colour === "rgb") {
      const c = v.colours[pixel++];
      if (c && (c[0] || c[1] || c[2])) lit(Math.max(c[0], c[1], c[2]) / 255, rgbHex(c));
    } else if (v.kind === "led") lit(v.brightness);
    else if (v.kind === "board") lit(boardLedLevel(v, f.pin ?? ""));
    else if (f.pin === "power") lit(1);
    else if (v.kind === "relay" && !f.pin && type === "relay-module-5v-1ch") lit(v.on ? 1 : 0);
  });
  return out;
}

// ---- moving parts

/** A servo's horn: the features that are it, and the spline it turns on (the highest standing cylinder). Null without a spline. */
export function hornOf(shape: PartShape): { pieces: number[]; x: number; y: number; r: number } | null {
  const shafts = shape.features.filter((f): f is Cyl => f.kind === "cylinder" && f.axis === "z");
  const spline = shafts.reduce<Cyl | undefined>((a, b) => (!a || b.z + b.h > a.z + a.h ? b : a), undefined);
  if (!spline) return null;
  const pieces = shape.features.flatMap((f, i) => (f.kind === "box" && f.servoHorn ? [i] : []));
  return { pieces, x: spline.x, y: spline.y, r: spline.diameter / 2 };
}

/** How far a horn is turned from its drawn place, degrees anticlockwise from above (the bench's way): a hobby servo's 90° and a bus servo's 180° are the drawing's. */
export function hornTurn(v: SimVisual | undefined): number | null {
  if (v?.kind === "servo") return v.angle - 90;
  if (v?.kind === "busServo") return v.angle - 180;
  return null;
}

/** A motor's output shaft, lying: the thinnest lying cylinder, as a box in the shape's frame and the axis it lies along. */
export function shaftOf(shape: PartShape): { x: number; y: number; w: number; d: number; axis: "x" | "y"; r: number } | null {
  const lying = shape.features.filter((f): f is Cyl => f.kind === "cylinder" && f.axis !== "z");
  const s = lying.reduce<Cyl | undefined>((a, b) => (!a || b.diameter < a.diameter ? b : a), undefined);
  if (!s || s.axis === "z") return null;
  const r = s.diameter / 2;
  return s.axis === "x" ? { x: s.x, y: s.y - r, w: s.h, d: s.diameter, axis: "x", r } : { x: s.x - r, y: s.y, w: s.diameter, d: s.h, axis: "y", r };
}

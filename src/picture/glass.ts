// One drawing of each display (R214, R215): what a part's glass shows for the
// console's visual, as plain steps in the glass's own millimetres (x right
// and y down from its top-left corner, as a screen's pixels count). The
// Picture view spells the steps as SVG (PartLive.tsx) and the 3D bench paints
// them on a canvas (`paintGlass`, src/bench/benchStage.ts), so both show the
// same pixels. Pure, apart from the painter, which draws on the context it is
// given.

import type { Feature } from "../parts/shapes";
import { HDMI_BARS, POINT_BIT, SEGMENT_LINES } from "../sim/displayLook";
import { screenRgba, type ScreenVisual } from "../sim/screenPicture";
import type { SimVisual } from "../sim/types";
import { mix } from "./finishes";
import { digitsPerScreen, inkRuns, LCD, lcdDots, matrixLit, oledRuns, runsPath, textRuns, type Run } from "./liveLook";

type Screen = Extract<Feature, { kind: "screen" }>;
/** What a drawing needs of a glass: its size, and a colour screen's own pixels. */
export type Face = Pick<Screen, "w" | "d" | "pixels">;

/** A soft light round what is lit: an LED's wide glow, or a pixel's narrow bloom. */
export type Haze = "glow" | "bloom";
/** How far each haze spreads, mm (its blur's standard deviation). */
export const HAZE_MM: Record<Haze, number> = { glow: 0.9, bloom: 0.22 };

export type GlassStep =
  | { kind: "rect"; x: number; y: number; w: number; h: number; fill: string; opacity?: number; haze?: Haze }
  | { kind: "path"; d: string; fill: string; opacity?: number; haze?: Haze }
  | { kind: "stroke"; d: string; stroke: string; width: number; opacity?: number; haze?: Haze }
  | { kind: "dot"; x: number; y: number; r: number; fill: string; opacity?: number }
  /** A colour screen's memory as the glass shows it (`screenRgba`), `w` x `h` of its own pixels over the whole glass. */
  | { kind: "picture"; v: ScreenVisual; w: number; h: number; turned: boolean };

export type GlassKind = "oled" | "lcd" | "matrix" | "digits" | "epaper" | "colour" | "hdmi";

export type Glass = {
  kind: GlassKind;
  /** The glass's size, mm. */
  w: number;
  d: number;
  /** Only the circle inside it shows (a round colour screen). */
  round: boolean;
  steps: GlassStep[];
  /** The light it gives off, for a glow round it: none for e-paper, which has none of its own. */
  light: { colour: string; level: number } | null;
  /** What the Picture view says of it in data attributes, for tests. */
  data: Record<string, string | number>;
};

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const lit = (runs: readonly Run[]) => runs.reduce((n, [, , k]) => n + k, 0);

/** Every cell of a grid as one path of small squares: the panel's unlit pixels. */
function gridPath(cols: number, rows: number, px: number, py: number, fill = 0.84): string {
  const runs: Run[] = [];
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) runs.push([x, y, 1]);
  return runsPath(runs, px, py, fill);
}

/** Lit pixels, crisp over their own haze. */
const litSteps = (d: string, colour: string, haze = 0.7): GlassStep[] =>
  d ? [{ kind: "path", d, fill: colour, opacity: haze, haze: "bloom" }, { kind: "path", d, fill: colour }] : [];

/** A small I²C OLED: white pixels on black, each a square of the panel's own grid. */
function oledGlass(f: Face, v: Extract<SimVisual, { kind: "oled" }>, type: string): Glass {
  const { w, h, runs } = oledRuns(v.lines, type, v.columns, v.rows);
  const px = f.w / w, py = f.d / h;
  return {
    kind: "oled", w: f.w, d: f.d, round: false,
    steps: [
      { kind: "rect", x: 0, y: 0, w: f.w, h: f.d, fill: "#030405" },
      // The panel's pixels as they are when dark: barely there, but a grid.
      { kind: "path", d: gridPath(w, h, px, py), fill: "#ffffff", opacity: 0.035 },
      ...litSteps(runsPath(runs, px, py), "#eef8ff"),
    ],
    light: { colour: "#dcefff", level: Math.min(1, (lit(runs) / (w * h)) * 4) },
    data: { "data-live-screen": "oled", "data-live-text": v.lines.join("\n") },
  };
}

const lcdOff = new Map<string, string>();
/** The LCD 1602: its backlit yellow-green glass with 16 x 2 character cells of 5 x 8 dots. */
function lcdGlass(f: Face, lines: string[]): Glass {
  const cw = f.w / LCD.columns, ch = f.d / LCD.rows;
  // Each cell's dots fill most of it, with the gap between characters the glass shows.
  const dot = Math.min((cw * 0.84) / LCD.dotsX, (ch * 0.86) / LCD.dotsY);
  const ox = (cw - dot * LCD.dotsX) / 2, oy = (ch - dot * LCD.dotsY) / 2;
  const sq = (c: number, r: number, x: number, y: number) => {
    const a = dot * 0.12;
    return `M${r3(c * cw + ox + x * dot + a)} ${r3(r * ch + oy + y * dot + a)}h${r3(dot - 2 * a)}v${r3(dot - 2 * a)}h${r3(2 * a - dot)}Z`;
  };
  // Every dot of the glass, made once for its size.
  const size = `${f.w}x${f.d}`;
  let off = lcdOff.get(size);
  if (off === undefined) {
    off = "";
    for (let r = 0; r < LCD.rows; r++) for (let c = 0; c < LCD.columns; c++) for (let y = 0; y < LCD.dotsY; y++) for (let x = 0; x < LCD.dotsX; x++) off += sq(c, r, x, y);
    lcdOff.set(size, off);
  }
  const on = lcdDots(lines).map(([c, r, x, y]) => sq(c, r, x, y)).join("");
  return {
    kind: "lcd", w: f.w, d: f.d, round: false,
    steps: [
      { kind: "rect", x: 0, y: 0, w: f.w, h: f.d, fill: "#a9cd3c" },
      { kind: "rect", x: 0, y: 0, w: f.w, h: f.d, fill: "#ffffff", opacity: 0.12 },
      { kind: "path", d: off, fill: "#1d2b06", opacity: 0.07 },
      ...(on ? [{ kind: "path", d: on, fill: "#1a2806", opacity: 0.88 } as const] : []),
    ],
    light: { colour: "#c9e86a", level: 1 },
    data: { "data-live-screen": "lcd", "data-live-text": lines.join("\n") },
  };
}

/** The MAX7219's 8 x 8 red LEDs, a lit one glowing and a dark one its dull red epoxy. */
function matrixGlass(f: Face, v: SimVisual | undefined): Glass {
  const dots = matrixLit(v);
  const p = f.w / 8, q = f.d / 8;
  const r = Math.min(p, q) * 0.36;
  const dot = (i: number) => `M${r3((i % 8) * p + p / 2 - r)} ${r3(Math.floor(i / 8) * q + q / 2)}a${r3(r)} ${r3(r)} 0 1 0 ${r3(2 * r)} 0a${r3(r)} ${r3(r)} 0 1 0 ${r3(-2 * r)} 0Z`;
  const on = dots.flatMap((l, i) => (l ? [dot(i)] : [])).join("");
  const n = dots.filter(Boolean).length;
  return {
    kind: "matrix", w: f.w, d: f.d, round: false,
    steps: [
      { kind: "rect", x: 0, y: 0, w: f.w, h: f.d, fill: "#0d0b0b" },
      { kind: "path", d: dots.map((_, i) => dot(i)).join(""), fill: "#3a1714" },
      ...(on ? [{ kind: "path", d: on, fill: "#ff2a1a", opacity: 0.75, haze: "glow" } as const, { kind: "path", d: on, fill: "#ff5a3c" } as const] : []),
    ],
    light: { colour: "#ff3b22", level: n / 64 },
    data: { "data-live-screen": "matrix", "data-live-lit": n },
  };
}

/** The slant of a segment display's digits, as the real ones lean: tan 8°. */
const SLANT = Math.tan((8 * Math.PI) / 180);

/** Segment digits across one glass: lit ones red at the display's brightness, the others faint, slanted. */
function digitsGlass(f: Face, cells: readonly number[], segments: 7 | 14, level: number): Glass {
  const n = Math.max(1, cells.length);
  const pitch = f.w / n;
  const h = f.d * 0.7;
  const w = Math.min(pitch * 0.58, h * 0.52);
  const stroke = w * 0.16;
  const x0 = (pitch - w) / 2 - stroke, y0 = (f.d - h) / 2;
  // A point of digit `i`'s own box (x across, y down), slanted and put in its place.
  const at = (i: number, x: number, y: number): [number, number] => [r3(x0 + i * pitch + x - SLANT * y), r3(y0 + y)];
  let off = "", on = "";
  const dots: GlassStep[] = [];
  const red = "#ff3524";
  let shown = 0;
  cells.forEach((cell, i) => {
    SEGMENT_LINES[segments].forEach(([a, b, c, d], bit) => {
      const [x1, y1] = at(i, a * w, (b * h) / 2);
      const [x2, y2] = at(i, c * w, (d * h) / 2);
      const seg = `M${x1} ${y1}L${x2} ${y2}`;
      if (((cell >> bit) & 1) === 1 && level > 0) {
        on += seg;
        shown++;
      } else off += seg;
    });
    const dp = ((cell >> POINT_BIT[segments]) & 1) === 1 && level > 0;
    const [px, py] = at(i, w + stroke * 1.6, h);
    dots.push({ kind: "dot", x: px, y: py, r: r3(stroke * 0.6), fill: red, opacity: dp ? 0.4 + 0.6 * level : 0.08 });
  });
  const width = r3(stroke);
  return {
    kind: "digits", w: f.w, d: f.d, round: false,
    steps: [
      { kind: "rect", x: 0, y: 0, w: f.w, h: f.d, fill: "#0c0a0a" },
      ...(off ? [{ kind: "stroke", d: off, stroke: red, width, opacity: 0.08 } as const] : []),
      ...(on
        ? [
            { kind: "stroke", d: on, stroke: red, width: r3(stroke * 1.6), opacity: 0.6 * level, haze: "glow" } as const,
            { kind: "stroke", d: on, stroke: mix(red, "#ffffff", 0.25), width, opacity: 0.4 + 0.6 * level } as const,
          ]
        : []),
      ...dots,
    ],
    light: { colour: red, level: level * Math.min(1, shown / (n * 4)) },
    data: { "data-live-screen": "digits" },
  };
}

/** The e-paper: ink on paper, in quarter shades, a run for each stretch of one shade; no light of its own. */
function paperGlass(f: Face, v: Extract<SimVisual, { kind: "epaper" }>): Glass {
  const rows = Math.floor(v.ink.length / v.cols);
  const px = f.w / v.cols, py = f.d / Math.max(1, rows);
  return {
    kind: "epaper", w: f.w, d: f.d, round: false,
    steps: [
      { kind: "rect", x: 0, y: 0, w: f.w, h: f.d, fill: "#e9e7de" },
      ...[...inkRuns(v.ink, v.cols)].map(([q, runs]): GlassStep => ({ kind: "path", d: runsPath(runs, px, py, 1.02), fill: "#1b1b1d", opacity: q })),
    ],
    light: null,
    data: { "data-live-screen": "epaper", "data-live-refreshes": v.refreshes },
  };
}

/** A colour screen (R198): its memory as the glass shows it, lit by its backlight; a round one only inside its circle. */
function colourGlass(f: Face, v: ScreenVisual): Glass {
  const w = f.pixels?.w ?? v.width, h = f.pixels?.h ?? v.height;
  const on = v.light > 0;
  return {
    kind: "colour", w: f.w, d: f.d, round: f.pixels?.round ?? v.round,
    steps: [
      // The backlight's spill round the glass's edge.
      ...(on ? [{ kind: "rect", x: -0.4, y: -0.4, w: f.w + 0.8, h: f.d + 0.8, fill: "#cfe2ff", opacity: 0.18 * v.light, haze: "glow" } as const] : []),
      { kind: "rect", x: 0, y: 0, w: f.w, h: f.d, fill: "#020203" },
      // The ST7735R module's glass lies 160 across a memory 128 wide: a quarter turn.
      ...(on ? [{ kind: "picture", v, w, h, turned: w !== h && (w > h) !== (v.width > v.height) } as const] : []),
    ],
    light: on ? { colour: "#cfe2ff", level: v.light } : null,
    data: { "data-live-screen": "colour", "data-live-version": v.version, "data-live-light": Math.round(v.light * 100) },
  };
}

/** The HDMI display (R201): the test picture's bars and the code's lines over them, never a board's desktop. */
function hdmiGlass(f: Face, v: Extract<SimVisual, { kind: "hdmi" }>): Glass {
  // The lines are 40 characters of 8 font dots across: a 320-dot-wide picture at the panel's shape.
  const W = 320, H = Math.round((W * f.d) / f.w);
  const px = f.w / W, py = f.d / H;
  const runs = v.lines.slice(0, 6).flatMap((line, i) => textRuns(line, 4, 6 + i * 11, 39));
  const bar = f.w / HDMI_BARS.length;
  return {
    kind: "hdmi", w: f.w, d: f.d, round: false,
    steps: [
      { kind: "rect", x: 0, y: 0, w: f.w, h: f.d, fill: "#020203" },
      ...HDMI_BARS.map((c, i): GlassStep => ({ kind: "rect", x: r3(i * bar), y: 0, w: r3(bar + 0.01), h: r3(f.d * 0.78), fill: c, opacity: runs.length ? 0.45 : 1 })),
      ...litSteps(runsPath(runs, px, py, 1), "#ffffff", 0.4),
    ],
    light: { colour: "#ffffff", level: 0.55 },
    data: { "data-live-screen": "hdmi" },
  };
}

/**
 * One glass of a part (`k` of its `of`, left to right): what its visual puts
 * there, or null (the still drawing's dark glass) while it has none.
 */
export function glassOf(type: string, f: Face, v: SimVisual | undefined, k = 0, of = 1): Glass | null {
  switch (v?.kind) {
    case "oled":
      return type === "lcd-1602-i2c" ? lcdGlass(f, v.lines) : oledGlass(f, v, type);
    case "matrix":
      return matrixGlass(f, v);
    case "digits":
      return digitsGlass(f, digitsPerScreen(v.cells, of)[k] ?? [], v.segments, v.level);
    case "epaper":
      return paperGlass(f, v);
    case "screen":
      return colourGlass(f, v);
    case "hdmi":
      return hdmiGlass(f, v);
    default:
      return null;
  }
}

/** Whether a glass is an LED matrix's face: square, with no pixels of its own (R177). */
export const isMatrixFace = (f: Face): boolean => Math.abs(f.w - f.d) < 0.01 && !f.pixels;

/** A glass with nothing running: the LED matrix's 64 dark LEDs, which show on its face; null for any other (plain dark glass). */
export function idleGlass(f: Face): Glass | null {
  return isMatrixFace(f) ? matrixGlass(f, undefined) : null;
}

// ---- the canvas painter (the bench)

/** The most canvas pixels along a glass's longer side, and the fewest a millimetre. */
const CANVAS_LONG = 768;
const CANVAS_MAX = 1024;

/**
 * A canvas for a glass: a colour screen's at a whole number of canvas pixels
 * to each of its own (so they stay square and sharp), any other at a few
 * hundred pixels along its longer side.
 */
export function glassCanvasSize(f: Face): [number, number] {
  if (f.pixels) {
    const k = Math.max(1, Math.round(CANVAS_LONG / Math.max(f.pixels.w, f.pixels.h)));
    return [Math.min(CANVAS_MAX, f.pixels.w * k), Math.min(CANVAS_MAX, f.pixels.h * k)];
  }
  const s = CANVAS_LONG / Math.max(f.w, f.d);
  return [Math.max(8, Math.min(CANVAS_MAX, Math.round(f.w * s))), Math.max(8, Math.min(CANVAS_MAX, Math.round(f.d * s)))];
}

/** What the painter needs of a canvas's 2D context. */
export type GlassContext = Pick<
  CanvasRenderingContext2D,
  "setTransform" | "fillRect" | "fill" | "stroke" | "beginPath" | "arc" | "drawImage" | "putImageData" | "clearRect"
> & {
  fillStyle: string | CanvasGradient | CanvasPattern;
  strokeStyle: string | CanvasGradient | CanvasPattern;
  globalAlpha: number;
  lineWidth: number;
  lineCap: CanvasLineCap;
  /** Undefined where the browser has no canvas filters (an older Safari): a haze is then a shadow's blur. */
  filter: string | undefined;
  shadowBlur: number;
  shadowColor: string;
  shadowOffsetX: number;
  shadowOffsetY: number;
  imageSmoothingEnabled: boolean;
  canvas: { width: number; height: number };
};

/** A scratch canvas for a colour screen's own pixels, which are then drawn over the glass without smoothing. */
export type Scratch = (w: number, h: number) => { ctx: GlassContext; image: CanvasImageSource } | null;

/**
 * Paint a glass on a canvas the glass fills, or its dark glass for null. The
 * steps are the Picture view's; a haze is a blur of the same size: a canvas
 * filter, or where there is none, the shadow of the shape drawn off the
 * canvas, which falls blurred where the shape belongs (so a haze never
 * draws its shape sharp, and digits and dots don't go bold).
 */
export function paintGlass(g: GlassContext, glass: Glass | null, scratch?: Scratch): void {
  const { width: cw, height: ch } = g.canvas;
  const filters = typeof g.filter === "string";
  const plain = () => {
    if (filters) g.filter = "none";
    g.shadowBlur = 0;
    g.shadowColor = "transparent";
    g.shadowOffsetX = 0;
    g.shadowOffsetY = 0;
  };
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 1;
  plain();
  g.fillStyle = "#020305";
  g.fillRect(0, 0, cw, ch);
  if (!glass) return;
  const sx = cw / glass.w, sy = ch / glass.d;
  const away = 2 * (cw + ch);
  for (const s of glass.steps) {
    g.setTransform(sx, 0, 0, sy, 0, 0);
    g.globalAlpha = s.kind === "picture" ? 1 : (s.opacity ?? 1);
    plain();
    const haze = s.kind === "picture" || s.kind === "dot" ? undefined : s.haze;
    if (haze) {
      const px = r3((HAZE_MM[haze] * (sx + sy)) / 2);
      if (filters) g.filter = `blur(${px}px)`;
      else {
        // A shadow's blur is twice the deviation a filter's blur names.
        g.setTransform(sx, 0, 0, sy, -away, 0);
        g.shadowOffsetX = away;
        g.shadowBlur = 2 * px;
        g.shadowColor = s.kind === "stroke" ? s.stroke : s.kind === "picture" ? "transparent" : s.fill;
      }
    }
    switch (s.kind) {
      case "rect":
        g.fillStyle = s.fill;
        g.fillRect(s.x, s.y, s.w, s.h);
        break;
      case "path":
        g.fillStyle = s.fill;
        g.fill(new Path2D(s.d));
        break;
      case "stroke":
        g.strokeStyle = s.stroke;
        g.lineWidth = s.width;
        g.lineCap = "round";
        g.stroke(new Path2D(s.d));
        break;
      case "dot":
        g.fillStyle = s.fill;
        g.beginPath();
        g.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        g.fill();
        break;
      case "picture": {
        const rgba = screenRgba(s.v, s.w, s.h, s.turned);
        const data = new ImageData(rgba as Uint8ClampedArray<ArrayBuffer>, s.w, s.h);
        g.setTransform(1, 0, 0, 1, 0, 0);
        if (s.w === cw && s.h === ch) g.putImageData(data, 0, 0);
        else {
          const pad = scratch?.(s.w, s.h);
          if (!pad) break;
          pad.ctx.putImageData(data, 0, 0);
          g.imageSmoothingEnabled = false;
          g.drawImage(pad.image, 0, 0, cw, ch);
        }
        break;
      }
    }
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 1;
  plain();
}

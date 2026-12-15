// The bench (R165): the design's parts on a desk, in millimetres, for the 3D
// view. Boards with a body (parts/bodies.ts) are drawn to their makers'
// sizes; every other part is a stand-in block whose size is only a look,
// never a figure. Parts keep the diagram's reading order (top to bottom, left
// to right) and are packed into rows, so the desk reads like the diagram.

import type { Design, PlacedPart } from "../design/types";
import { bodyOf, type BoardBody } from "../parts/bodies";
import type { PartShape } from "../parts/shapes";
import { getPart } from "../parts/catalog";
import { shapeOf } from "../parts/shapeData";
import { shapeBounds } from "../parts/shapes";
import type { Category } from "../parts/types";
import { PLATE, plateFor, plateRows, type Plate } from "./plates";

/** How a part is drawn: its body, or a stand-in shape. */
export type Look = "board" | "block" | "led" | "button" | "servo" | "motor" | "strip" | "screen";

export type BenchItem = {
  part: PlacedPart;
  look: Look;
  body: BoardBody | null;
  /** Its detailed shape, drawn at its real size (R169), or null: a stand-in. */
  shape: PartShape | null;
  /** The footprint (x, y) and height, mm. A board's is its outline's; a stand-in's is a look. */
  size: [number, number, number];
  /** The footprint's lower-left corner on the desk (a board's overhanging connectors included). */
  x: number;
  y: number;
  /** Where the part's own frame starts: a board's outline corner, inside its footprint by any overhang; else the footprint's corner. */
  origin: [number, number];
  /** How far its frame is raised so its lowest point rests on the desk (a board on pins soldered from below). */
  lift: number;
  /** The plate in front of it for the wired pins its shape doesn't place (R194), on the desk like the part, or null. */
  plate: Plate | null;
};

/** Stand-in sizes by look, then by category: a look, not a part's size. */
const LOOK_SIZE: Partial<Record<Look, [number, number, number]>> = {
  led: [8, 8, 9],
  button: [10, 10, 6],
  servo: [24, 14, 24],
  motor: [36, 24, 22],
  strip: [60, 12, 3],
  screen: [28, 28, 4],
};
const CATEGORY_SIZE: Record<Category, [number, number, number]> = {
  Boards: [70, 50, 12],
  Motors: [36, 24, 22],
  Drivers: [42, 42, 14],
  Sensors: [32, 22, 10],
  Displays: [28, 28, 4],
  Power: [50, 32, 18],
  Helpers: [26, 18, 8],
};

const LOOK_BY_TYPE: Record<string, Look> = {
  "led-5mm": "led",
  "push-button-6mm": "button",
  "limit-switch": "button",
  sg90: "servo",
  mg90s: "servo",
  mg996r: "servo",
  sts3215: "servo",
  "tt-gear-motor": "motor",
  "n20-encoder-motor": "motor",
  "nema17-stepper": "motor",
  "ws2812b-strip": "strip",
  "neopixel-ring-16": "strip",
  "ssd1306-oled-i2c": "screen",
  "ssd1306-oled-128x32-i2c": "screen",
  "sh1106-oled-i2c": "screen",
  "waveshare-oled-049-i2c": "screen",
  "lcd-1602-i2c": "screen",
  "max7219-matrix": "screen",
  "max7219-digits": "screen",
  "tm1637-display": "screen",
  "ht16k33-alphanumeric": "screen",
  "epaper-2in13-v4": "screen",
  "st7735r-tft-128x160": "screen",
  "st7789-tft-240x240": "screen",
  "gc9a01-tft-round": "screen",
  "ili9341-tft-touch": "screen",
  "ssd1351-oled-128x128": "screen",
  "ssd1331-oled-96x64": "screen",
  "sharp-memory-lcd-144x168": "screen",
};

export const ROW_MAX = 240;
export const GAP = 14;

export function lookOf(type: string): Look {
  if (bodyOf(type)) return "board";
  return LOOK_BY_TYPE[type] ?? "block";
}

function sizeOf(p: PlacedPart, look: Look, body: BoardBody | null): [number, number, number] {
  if (body) {
    const reach = (edge: "left" | "right" | "top" | "bottom") =>
      Math.max(0, ...body.connectors.filter((c) => c.edge === edge).map((c) => c.overhang), ...body.beyond.filter((b) => b.edge === edge).map((b) => b.mm));
    return [body.outline.length + reach("left") + reach("right"), body.outline.width + reach("top") + reach("bottom"), body.thickness.mm + body.above.mm];
  }
  return LOOK_SIZE[look] ?? CATEGORY_SIZE[getPart(p.type)?.category ?? "Helpers"];
}

/** The diagram's reading order: rows of parts whose tops are within this many diagram units. */
const ROW_BAND = 120;

export function benchLayout(design: Design): BenchItem[] {
  const parts = [...design.parts].sort((a, b) => Math.floor(a.y / ROW_BAND) - Math.floor(b.y / ROW_BAND) || a.x - b.x);
  const items: BenchItem[] = [];
  let x = 0;
  let rowTop = 0; // rows run towards −y, away from the viewer's back edge
  let rowDepth = 0;
  for (const part of parts) {
    const body = bodyOf(part.type);
    const look = lookOf(part.type);
    const shape = shapeOf(part.type);
    // A part with a shape (R169) is laid out by what its features reach, at its real size.
    const bounds = shape ? shapeBounds(shape) : null;
    // Its height counts what reaches below its board (pins soldered from below), which it stands on.
    const size: [number, number, number] = bounds ? [bounds[2] - bounds[0], bounds[3] - bounds[1], bounds[4] - bounds[5]] : sizeOf(part, look, body);
    // Its plate (R194) stands in front of it, so the row is as deep as both and the part as wide as either.
    const plateSize = plateFor(plateRows(design, part), size[0]);
    const across = Math.max(size[0], plateSize?.w ?? 0);
    const deep = size[1] + (plateSize ? PLATE.gap + plateSize.d : 0);
    if (x > 0 && x + across > ROW_MAX) {
      rowTop -= rowDepth + GAP;
      x = 0;
      rowDepth = 0;
    }
    // Where the part's own frame starts inside its footprint: by what reaches left of and below it
    // (a shape's features, or a board's overhanging connectors).
    const left = bounds ? -bounds[0] : body ? Math.max(0, ...body.connectors.filter((c) => c.edge === "left").map((c) => c.overhang)) : 0;
    const bottom = bounds ? -bounds[1] : body ? Math.max(0, ...body.connectors.filter((c) => c.edge === "bottom").map((c) => c.overhang)) : 0;
    const y = rowTop - size[1];
    const plate = plateSize ? { ...plateSize, x, y: y - PLATE.gap - plateSize.d } : null;
    items.push({ part, look, body, shape, size, x, y, origin: [x + left, y + bottom], lift: bounds ? -bounds[5] : 0, plate });
    x += across + GAP;
    rowDepth = Math.max(rowDepth, deep);
  }
  // Centre the desk on the origin.
  if (items.length) {
    const minX = Math.min(...items.map((i) => i.x));
    const maxX = Math.max(...items.map((i) => i.x + Math.max(i.size[0], i.plate?.w ?? 0)));
    const minY = Math.min(...items.map((i) => i.plate?.y ?? i.y));
    const maxY = Math.max(...items.map((i) => i.y + i.size[1]));
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    for (const i of items) {
      i.x -= cx;
      i.y -= cy;
      i.origin = [i.origin[0] - cx, i.origin[1] - cy];
      if (i.plate) i.plate = { ...i.plate, x: i.plate.x - cx, y: i.plate.y - cy };
    }
  }
  return items;
}

/** The design's boards that can be enclosed, in design order. */
export function enclosable(design: Design): PlacedPart[] {
  return design.parts.filter((p) => bodyOf(p.type) !== null);
}

/** How many 5 mm LEDs the design places (the lid's LED holes). */
export function ledCount(design: Design): number {
  return design.parts.filter((p) => p.type === "led-5mm").length;
}

// What the bench lights (R165), from the console's visuals: a part's LEDs by
// the rule the drawing follows (`litLeds`, R214–R215: a board's by the pin
// its shape names, or its power), an LED matrix's 64 (R177), and a colour
// screen whose backlight is on (R198). Pure, so the view can say it in a
// data attribute and tests can read it without WebGL.

import type { BenchItem } from "./layout";
import { litLeds } from "../picture/liveLook";
import type { BoardPinState, SimVisual } from "../sim/types";

/** How lit a board pin makes its LED: a level, or a PWM's duty. */
export function brightness(s: BoardPinState | undefined): number {
  if (!s) return 0;
  if (s.kind === "out") return s.level;
  if (s.kind === "pwm") return Math.max(0, Math.min(1, s.duty));
  return 0;
}

/**
 * A board LED's level, 0..1: its pin's drive, or 1 for a power LED while the
 * board is simulated (its visual is there). An LED with no pin (the USB
 * chip's TX and RX, an RGB LED's data line) stays dark.
 */
export function boardLedLevel(v: SimVisual | undefined, pin: string): number {
  if (v?.kind !== "board") return 0;
  if (pin === "power") return 1;
  return pin ? brightness(v.pins[pin]) : 0;
}

/**
 * An 8x8 LED matrix's 64 LEDs, top row first and left to right, as the
 * console's `matrix` visual holds them (a byte a row, bit 7 at the left);
 * all dark for anything else (R177).
 */
export function matrixDots(v: SimVisual | undefined): boolean[] {
  const rows = v?.kind === "matrix" ? v.rows : [];
  return Array.from({ length: 64 }, (_, i) => (((rows[i >> 3] ?? 0) >> (7 - (i & 7))) & 1) === 1);
}

/** A board's own LED (its body's) at a place of its shape, by its id; undefined for an LED the body doesn't list. */
export function bodyLedAt(item: BenchItem, x: number, y: number): string | undefined {
  return item.body?.leds.find((l) => Math.hypot(l.x - x, l.y - y) < 1.5)?.id;
}

/**
 * Everything lit now, sorted: `part:led` for a board's LED (its body's id),
 * `part` for any other part with an LED lit, an LED matrix with an LED on or
 * a colour screen alight. A part with a shape is lit as it is drawn
 * (`litLeds`); a stand-in LED by its brightness.
 */
export function litNow(items: BenchItem[], visuals: ReadonlyMap<string, SimVisual> | null): string[] {
  const out = new Set<string>();
  for (const item of items) {
    const id = item.part.id;
    const v = visuals?.get(id);
    if (item.shape) {
      for (const l of litLeds(item.part.type, item.shape, v)) {
        const on = item.body ? bodyLedAt(item, l.x, l.y) : undefined;
        out.add(item.body ? `${id}:${on ?? `${l.x},${l.y}`}` : id);
      }
    } else if (v?.kind === "led" && v.brightness > 0) out.add(id);
    if (matrixDots(v).some(Boolean)) out.add(id);
    else if (v?.kind === "screen" && v.light > 0) out.add(id);
  }
  return [...out].sort();
}

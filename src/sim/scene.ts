// The camera test scene: a deterministic description of what every simulated
// camera sees, and the two functions that turn it into pixels. The page draws
// its thumbnail from `pixel` and the Python lab (lab/py/vizio_lab/scene.py,
// task 2.6) implements the same formulas; `scene.fixtures.json` holds corner
// pixels from three frames that both sides must reproduce exactly.
//
// The scene (u, v run 0..1 across the frame, from the top left, sampled at the
// pixel's centre: u = (x + 0.5) / width):
//   - sky above the horizon (v < 0.6): a vertical gradient, (30, 100, 200) at
//     the top to (170, 210, 250) at the horizon;
//   - ground below it: (90, 80, 60) at the horizon to (60, 55, 40) at the
//     bottom;
//   - one round object, centre (0.5, 0.62) with the horizontal axis measured
//     in heights so it stays round, radius r = K / distance (a fraction of the
//     frame height; K = 6.3, so 0.15 at the default 42 cm), clamped to
//     0.02..0.45. It is (220, 60, 50) darkened by 30 % towards its rim. A
//     camera that doesn't measure distance sees it at 42 cm;
//   - a marker on the bottom edge (v > 0.94): a white block 4 % wide whose
//     left edge sits at (counter mod 100) / 100 of the width;
//   - brightness: every colour channel is multiplied by light / 100;
//   - noise: ±4 levels per channel, from `noiseAt` (below), added after the
//     brightness;
//   - depth (mm), cameras that measure it only: the object is its distance
//     × 10, everything else is a back wall at 4000 mm above the horizon and a
//     floor from 4000 mm at the horizon to 500 mm at the bottom; ±0.5 % noise.
// Made up to show what code does with a frame; never a measurement.

import { mulberry32 } from "./noise";
import type { CameraFrame } from "./types";

export type Rgb = [number, number, number];

/** "42 cm" is where the object is 0.15 of the frame tall. */
const K = 6.3;
export const DEFAULT_OBJECT_CM = 42;
const HORIZON = 0.6;
const NOISE_LEVELS = 4;
const WALL_MM = 4000;
const NEAR_FLOOR_MM = 500;

/**
 * A [0, 1) value per (counter, x, y, salt): mulberry32 seeded from
 * `(counter * 73856093) ^ (x * 19349663) ^ (y * 83492791) ^ (salt * 2654435761)`,
 * each product a 32-bit wrapping multiply, the result unsigned.
 */
export function noiseAt(counter: number, x: number, y: number, salt = 0): number {
  const seed =
    (Math.imul(counter, 73856093) ^ Math.imul(x, 19349663) ^ Math.imul(y, 83492791) ^ Math.imul(salt, 2654435761)) >>>
    0;
  return mulberry32(seed)();
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** The object's radius as a fraction of the frame height. */
export function objectRadius(frame: Pick<CameraFrame, "distanceCm">): number {
  const cm = frame.distanceCm === null ? DEFAULT_OBJECT_CM : Math.max(1, frame.distanceCm);
  return clamp(K / cm, 0.02, 0.45);
}

/** How far into the object (0 centre, 1 rim) a point is, or null outside it. */
function insideObject(frame: CameraFrame, u: number, v: number): number | null {
  const r = objectRadius(frame);
  const dx = (u - 0.5) * (frame.width / frame.height);
  const dy = v - 0.62;
  const d = Math.hypot(dx, dy) / r;
  return d <= 1 ? d : null;
}

/** The colour at pixel (x, y), 0..255 per channel. `noise: false` leaves the per-pixel noise out (the page's thumbnail). */
export function pixel(frame: CameraFrame, x: number, y: number, noise = true): Rgb {
  const u = (x + 0.5) / frame.width;
  const v = (y + 0.5) / frame.height;
  let base: Rgb;
  const d = insideObject(frame, u, v);
  const marker = (frame.counter % 100) / 100;
  if (v > 0.94 && u >= marker && u < marker + 0.04) base = [255, 255, 255];
  else if (d !== null) {
    const k = 1 - 0.3 * d * d;
    base = [220 * k, 60 * k, 50 * k];
  } else if (v < HORIZON) {
    const t = v / HORIZON;
    base = [mix(30, 170, t), mix(100, 210, t), mix(200, 250, t)];
  } else {
    const t = (v - HORIZON) / (1 - HORIZON);
    base = [mix(90, 60, t), mix(80, 55, t), mix(60, 40, t)];
  }
  const b = clamp(frame.light, 0, 100) / 100;
  return base.map((c, i) => {
    const n = noise ? (noiseAt(frame.counter, x, y, i + 1) * 2 - 1) * NOISE_LEVELS : 0;
    return clamp(Math.round(c * b + n), 0, 255);
  }) as Rgb;
}

/** The distance in mm at pixel (x, y), or 0 for a camera that doesn't measure it. */
export function depth(frame: CameraFrame, x: number, y: number): number {
  if (frame.distanceCm === null) return 0;
  const u = (x + 0.5) / frame.width;
  const v = (y + 0.5) / frame.height;
  let mm: number;
  if (insideObject(frame, u, v) !== null) mm = frame.distanceCm * 10;
  else if (v < HORIZON) mm = WALL_MM;
  else mm = mix(WALL_MM, NEAR_FLOOR_MM, (v - HORIZON) / (1 - HORIZON));
  const n = (noiseAt(frame.counter, x, y, 9) * 2 - 1) * 0.005;
  return Math.max(0, Math.round(mm * (1 + n)));
}

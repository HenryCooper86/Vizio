// A colour screen's picture (R198), sampled from its `screen` visual for the
// two places that show it: the diagram's badge (a small BMP, so it needs no
// canvas) and the bench's part face (a canvas's ImageData). Nearest-neighbour,
// dimmed by the backlight, black outside a round panel's circle. Pure.

import { rgbOf } from "./devices/screenMath";
import type { SimVisual } from "./types";

export type ScreenVisual = Extract<SimVisual, { kind: "screen" }>;

/**
 * The picture at `w` x `h` as RGBA, row 0 at the top. `turned`: the glass is
 * mounted a quarter turn from the controller's memory (the ST7735R module's
 * glass lies 160 pixels across a memory 128 wide), so memory columns run along the
 * picture's height and memory row 0 up its left side: picture (px, py)
 * shows memory (width - 1 - py, px), scaled. Which way the maker turned it is not known: a look only.
 */
export function screenRgba(v: ScreenVisual, w: number, h: number, turned = false): Uint8ClampedArray {
  const out = new Uint8ClampedArray(w * h * 4);
  const light = Math.max(0, Math.min(1, v.light));
  const [mw, mh] = turned ? [v.height, v.width] : [v.width, v.height];
  for (let py = 0; py < h; py++) {
    for (let px = 0; px < w; px++) {
      const o = (py * w + px) * 4;
      out[o + 3] = 255;
      if (light <= 0) continue;
      if (v.round) {
        const dx = (px + 0.5) / w - 0.5;
        const dy = (py + 0.5) / h - 0.5;
        if (dx * dx + dy * dy > 0.25) continue;
      }
      // The picture's pixel in the glass's own grid, then in memory.
      const gx = Math.min(mw - 1, Math.floor(((px + 0.5) / w) * mw));
      const gy = Math.min(mh - 1, Math.floor(((py + 0.5) / h) * mh));
      const [x, y] = turned ? [v.width - 1 - gy, gx] : [gx, gy];
      const [r, g, b] = rgbOf(v.pixels[y * v.width + x] ?? 0);
      out[o] = r * light;
      out[o + 1] = g * light;
      out[o + 2] = b * light;
    }
  }
  return out;
}

/** RGBA as a 24-bit BMP data URL: bottom row first, each row padded to four bytes. */
export function bmpDataUrl(rgba: Uint8ClampedArray, w: number, h: number): string {
  const row = Math.ceil((w * 3) / 4) * 4;
  const size = 54 + row * h;
  const bytes = new Uint8Array(size);
  const view = new DataView(bytes.buffer);
  bytes[0] = 0x42; // "BM"
  bytes[1] = 0x4d;
  view.setUint32(2, size, true);
  view.setUint32(10, 54, true); // where the pixels start
  view.setUint32(14, 40, true); // BITMAPINFOHEADER
  view.setInt32(18, w, true);
  view.setInt32(22, h, true); // positive: bottom-up
  view.setUint16(26, 1, true); // planes
  view.setUint16(28, 24, true); // bits a pixel
  view.setUint32(34, row * h, true);
  for (let y = 0; y < h; y++) {
    const at = 54 + (h - 1 - y) * row;
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      bytes[at + x * 3] = rgba[i + 2];
      bytes[at + x * 3 + 1] = rgba[i + 1];
      bytes[at + x * 3 + 2] = rgba[i];
    }
  }
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:image/bmp;base64,${btoa(text)}`;
}

/** The longest side of the diagram badge's picture, in samples (drawn at half that, so text two font dots high still reads). */
export const BADGE_SAMPLES = 96;

const badgeCache = new WeakMap<Uint16Array, { key: string; url: string }>();
/** The badge's picture, made again only when the screen's version or light changes. */
export function screenBadge(v: ScreenVisual): { url: string; w: number; h: number } {
  const k = BADGE_SAMPLES / Math.max(v.width, v.height);
  const w = Math.max(1, Math.round(v.width * k));
  const h = Math.max(1, Math.round(v.height * k));
  const key = `${v.version}:${v.light}`;
  const had = badgeCache.get(v.pixels);
  if (had && had.key === key) return { url: had.url, w, h };
  const url = bmpDataUrl(screenRgba(v, w, h), w, h);
  badgeCache.set(v.pixels, { key, url });
  return { url, w, h };
}

// The colour screen's picture for the diagram's badge and the bench's glass (R198).

import { describe, expect, it } from "vitest";
import { bmpDataUrl, screenBadge, screenRgba, type ScreenVisual } from "./screenPicture";

const visual = (width: number, height: number, fill: (x: number, y: number) => number, extra: Partial<ScreenVisual> = {}): ScreenVisual => ({
  kind: "screen",
  width,
  height,
  round: false,
  light: 1,
  pixels: Uint16Array.from({ length: width * height }, (_, i) => fill(i % width, Math.floor(i / width))),
  version: 1,
  ...extra,
});
const at = (rgba: Uint8ClampedArray, w: number, x: number, y: number) => Array.from(rgba.slice((y * w + x) * 4, (y * w + x) * 4 + 4));

describe("screenRgba", () => {
  it("samples the memory nearest-neighbour, RGB565 widened to 8 bits a channel", () => {
    const v = visual(4, 2, (x) => (x < 2 ? 0xf800 : 0x001f));
    const px = screenRgba(v, 4, 2);
    expect(at(px, 4, 0, 0)).toEqual([255, 0, 0, 255]);
    expect(at(px, 4, 3, 1)).toEqual([0, 0, 255, 255]);
  });

  it("is black with the backlight off, dimmed by a part-lit one, and black outside a round glass", () => {
    expect(at(screenRgba(visual(2, 2, () => 0xffff, { light: 0 }), 2, 2), 2, 0, 0)).toEqual([0, 0, 0, 255]);
    expect(at(screenRgba(visual(2, 2, () => 0xffff, { light: 0.5 }), 2, 2), 2, 0, 0)).toEqual([128, 128, 128, 255]);
    const round = screenRgba(visual(8, 8, () => 0xffff, { round: true }), 8, 8);
    expect(at(round, 8, 0, 0)).toEqual([0, 0, 0, 255]);
    expect(at(round, 8, 4, 4)).toEqual([255, 255, 255, 255]);
  });

  it("turned a quarter: memory row 0 runs up the picture's left side", () => {
    // Memory 2 wide, 3 tall; only memory (0, 0) is white.
    const v = visual(2, 3, (x, y) => (x === 0 && y === 0 ? 0xffff : 0));
    const px = screenRgba(v, 3, 2, true);
    expect(at(px, 3, 0, 1)).toEqual([255, 255, 255, 255]);
    expect([0, 1, 2].flatMap((x) => [0, 1].map((y) => at(px, 3, x, y)[0])).filter((c) => c > 0)).toHaveLength(1);
  });
});

describe("the badge's BMP", () => {
  it("is a 24-bit bottom-up BMP of the right size", () => {
    const url = bmpDataUrl(new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255]), 3, 1);
    const bytes = Uint8Array.from(atob(url.split(",")[1]), (c) => c.charCodeAt(0));
    expect(String.fromCharCode(bytes[0], bytes[1])).toBe("BM");
    expect(bytes.length).toBe(54 + 12);
    expect(Array.from(bytes.slice(54, 63))).toEqual([0, 0, 255, 0, 255, 0, 255, 0, 0]);
  });

  it("is made again only when the screen's version or light changes", () => {
    const v = visual(240, 240, () => 0x07e0);
    const a = screenBadge(v);
    expect([a.w, a.h]).toEqual([96, 96]);
    expect(screenBadge({ ...v }).url).toBe(a.url);
    v.pixels.fill(0xf800);
    expect(screenBadge({ ...v }).url).toBe(a.url); // the same version: not looked at again
    expect(screenBadge({ ...v, version: 2 }).url).not.toBe(a.url);
    expect(screenBadge(visual(240, 320, () => 0)).w).toBe(72);
  });
});

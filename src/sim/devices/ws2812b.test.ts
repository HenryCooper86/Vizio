import { describe, expect, it } from "vitest";
import { getPart } from "../../parts/catalog";
import type { DeviceContext } from "../types";
import { ledCount, ws2812b } from "./ws2812b";

const ctxWith = (settings: Record<string, number | string | boolean> = {}): DeviceContext => ({
  partId: "s",
  part: { id: "s", type: "ws2812b-strip", name: "", x: 0, y: 0, settings },
  def: getPart("ws2812b-strip")!,
  random: () => 0,
  fixedLevel: () => null,
  neighbour: () => null,
});
const colours = (d: ReturnType<typeof ws2812b>) => {
  const v = d.visual(0);
  return v.kind === "pixels" ? v.colours : [];
};

describe("WS2812B strip", () => {
  it("has the part's default 8 LEDs, all off at power-on", () => {
    const d = ws2812b(ctxWith());
    expect(colours(d)).toEqual(Array.from({ length: 8 }, () => [0, 0, 0]));
    expect(d.scene).toEqual([]);
  });

  it("takes its LED count from the `leds` setting", () => {
    expect(colours(ws2812b(ctxWith({ leds: 1 })))).toHaveLength(1);
    expect(colours(ws2812b(ctxWith({ leds: 30 })))).toHaveLength(30);
    expect(colours(ws2812b(ctxWith({ leds: 60 })))).toHaveLength(60);
  });

  it("keeps the count in 1..60 whatever the setting holds", () => {
    expect(ledCount({ leds: 0 })).toBe(1);
    expect(ledCount({ leds: 500 })).toBe(60);
    expect(ledCount({ leds: 7.6 })).toBe(8);
    expect(ledCount({ leds: "ten" })).toBe(8);
    expect(ledCount({})).toBe(8);
  });

  it("shows the colours setPixels was given, LED 0 first", () => {
    const d = ws2812b(ctxWith({ leds: 3 }));
    d.setPixels!([[255, 0, 0], [0, 128, 255], [1, 2, 3]]);
    expect(colours(d)).toEqual([[255, 0, 0], [0, 128, 255], [1, 2, 3]]);
  });

  it("a short list leaves the rest dark, a long one is cut at the strip's length", () => {
    const d = ws2812b(ctxWith({ leds: 3 }));
    d.setPixels!([[9, 9, 9]]);
    expect(colours(d)).toEqual([[9, 9, 9], [0, 0, 0], [0, 0, 0]]);
    d.setPixels!([[1, 1, 1], [2, 2, 2], [3, 3, 3], [4, 4, 4], [5, 5, 5]]);
    expect(colours(d)).toEqual([[1, 1, 1], [2, 2, 2], [3, 3, 3]]);
    d.setPixels!([]);
    expect(colours(d)).toEqual([[0, 0, 0], [0, 0, 0], [0, 0, 0]]);
  });

  it("clamps and rounds each channel to 0..255, and takes a missing or odd value as 0", () => {
    const d = ws2812b(ctxWith({ leds: 3 }));
    d.setPixels!([[300, -5, 127.6], [Number.NaN, Infinity, 1], [7] as unknown as number[]]);
    expect(colours(d)).toEqual([[255, 0, 128], [0, 0, 1], [7, 0, 0]]);
    d.setPixels!([null as unknown as number[], "red" as unknown as number[]]);
    expect(colours(d)).toEqual([[0, 0, 0], [0, 0, 0], [0, 0, 0]]);
    d.setPixels!(null as unknown as number[][]);
    expect(colours(d)).toEqual([[0, 0, 0], [0, 0, 0], [0, 0, 0]]);
  });

  it("each visual is a copy, and the pin levels do nothing", () => {
    const d = ws2812b(ctxWith({ leds: 2 }));
    d.setPixels!([[1, 2, 3]]);
    colours(d)[0][0] = 99;
    expect(colours(d)[0]).toEqual([1, 2, 3]);
    d.write("din", { kind: "level", level: 1 }, 0);
    expect(d.read("din", 0)).toBeNull();
    expect(colours(d)[0]).toEqual([1, 2, 3]);
  });
});

import { describe, expect, it } from "vitest";
import { getPart } from "../../parts/catalog";
import type { DeviceContext } from "../types";
import { ssd1306 } from "./ssd1306";

const ctx: DeviceContext = {
  partId: "o",
  part: { id: "o", type: "ssd1306-oled-i2c", name: "", x: 0, y: 0, settings: {} },
  def: getPart("ssd1306-oled-i2c")!,
  random: () => 0,
  fixedLevel: () => null,
  neighbour: () => null,
};

describe("SSD1306", () => {
  it("sits at 0x3C and takes commands and data silently", () => {
    const o = ssd1306(ctx);
    expect(o.i2c!.address).toBe(0x3c);
    o.i2c!.write([0x00, 0xae, 0xaf], 0);
    o.i2c!.write([0x40, 0xff, 0xff], 0);
    expect(o.visual(0)).toEqual({ kind: "oled", lines: [] });
  });

  it("shows at most 4 lines of 16 characters", () => {
    const o = ssd1306(ctx);
    o.showText!(["Hello", "0123456789abcdefXYZ", "3", "4", "5"]);
    expect(o.visual(0)).toEqual({ kind: "oled", lines: ["Hello", "0123456789abcdef", "3", "4"] });
  });

  it("takes one string as newline-separated lines", () => {
    const o = ssd1306(ctx);
    (o.showText as unknown as (s: string) => void)("a\nb");
    expect(o.visual(0)).toEqual({ kind: "oled", lines: ["a", "b"] });
  });

  it("each visual is a fresh copy", () => {
    const o = ssd1306(ctx);
    o.showText!(["a"]);
    const v = o.visual(0);
    if (v.kind === "oled") v.lines.push("b");
    expect(o.visual(0)).toEqual({ kind: "oled", lines: ["a"] });
  });
});

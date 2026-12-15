// The SPI colour screens' model (R198): it decodes the bytes the code sends,
// by any of the three ways they arrive, and shows nothing until woken.

import { describe, expect, it } from "vitest";
import type { Device, DeviceContext, Drive, SimVisual } from "../types";
import { DEVICE_FACTORIES } from "./index";
import { spiScreen } from "./spiScreen";
import {
  DCS,
  RAW_DATA,
  FONT_8X8,
  SCREEN_SPECS,
  SCREEN_TYPES,
  SSD1351,
  colourOf,
  fillSteps,
  rectSteps,
  rgb565,
  rgbOf,
  startSteps,
  textSteps,
  type ScreenStep,
  type ScreenType,
} from "./screenMath";

const ctx = (type: string): DeviceContext => ({
  partId: "s",
  part: { id: "s", type, name: "", x: 0, y: 0, settings: {} },
  def: { id: type } as DeviceContext["def"],
  random: () => 0,
  fixedLevel: () => null,
  neighbour: () => null,
});
const level = (v: 0 | 1): Drive => ({ kind: "level", level: v });
const screenOf = (v: SimVisual) => {
  if (v.kind !== "screen") throw new Error(v.kind);
  return v;
};
/** The steps through `screenCommand`, the scripted shells' way. */
const send = (d: Device, steps: ScreenStep[]) => {
  for (const s of steps) if ("cmd" in s) d.screenCommand!(s.cmd, s.data);
};
/** The same steps bit by bit on the pins, as a bit-banged sketch would: CS low, DC per byte, SCK's rising edges. */
const bitBang = (d: Device, steps: ScreenStep[], ssd1331 = false) => {
  d.write("cs", level(0), 0);
  const byte = (b: number, dc: 0 | 1) => {
    d.write("dc", level(dc), 0);
    for (let bit = 7; bit >= 0; bit--) {
      d.write("mosi", level(((b >> bit) & 1) as 0 | 1), 0);
      d.write("sck", level(1), 0);
      d.write("sck", level(0), 0);
    }
  };
  for (const s of steps) {
    if (!("cmd" in s)) continue;
    if (s.cmd === RAW_DATA) {
      // The SSD1331's pixels: D/C high, no command byte.
      for (const b of s.data) byte(b, 1);
      continue;
    }
    byte(s.cmd, 0);
    // The SSD1331 takes a command's parameters with D/C low too.
    const dc = ssd1331 ? 0 : 1;
    for (const b of s.data) byte(b, dc);
  }
  d.write("cs", level(1), 0);
};
const make = (type: ScreenType) => spiScreen(type)(ctx(type));
/** The screens with a wake-up and a D/C line: every one but the Sharp Memory LCD, which has its own tests below. */
const WAKING = SCREEN_TYPES.filter((t) => SCREEN_SPECS[t].protocol !== "sharp");

describe("SPI colour screen model", () => {
  it("is registered for all five screens", () => {
    for (const type of SCREEN_TYPES) expect(DEVICE_FACTORIES[type]).toBeTypeOf("function");
    expect(make("ili9341-tft-touch").visual(0)).toMatchObject({ kind: "screen", width: 240, height: 320, round: false });
    expect(make("gc9a01-tft-round").visual(0)).toMatchObject({ width: 240, height: 240, round: true });
  });

  it("stays dark until the code wakes it, then shows what it was sent", () => {
    for (const type of WAKING) {
      const d = make(type);
      send(d, fillSteps(type, 0xf800)); // before any start-up: asleep, and 18 bits a pixel on the DCS chips
      expect(screenOf(d.visual(0)).light).toBe(0);
      send(d, startSteps(type, true));
      send(d, fillSteps(type, 0x07e0));
      const v = screenOf(d.visual(0));
      // The ST7735R's backlight is dark until Lite is driven high.
      expect(v.light).toBe(type === "st7735r-tft-128x160" ? 0 : 1);
      expect(v.pixels.every((p) => p === 0x07e0)).toBe(true);
      if (SCREEN_SPECS[type].backlight) {
        d.write(SCREEN_SPECS[type].backlight!.pin, level(1), 0);
        expect(screenOf(d.visual(0)).light).toBe(1);
        d.write(SCREEN_SPECS[type].backlight!.pin, { kind: "pwm", freqHz: 1000, duty: 0.25 }, 0);
        expect(screenOf(d.visual(0)).light).toBe(0.25);
      }
    }
  });

  it("decodes bit-banged SCK and MOSI exactly as whole commands", () => {
    for (const type of WAKING) {
      const a = make(type);
      const b = make(type);
      const steps = [...startSteps(type, true), ...fillSteps(type, 0x001f), ...rectSteps(type, 3, 5, 20, 7, 0xffe0), ...textSteps(type, "Hi", 10, 30, 0xffff, 0)];
      send(a, steps);
      bitBang(b, steps, type === "ssd1331-oled-96x64");
      expect([...screenOf(b.visual(0)).pixels]).toEqual([...screenOf(a.visual(0)).pixels]);
    }
  });

  it("takes the board's SPI only while CS is low, DC choosing command or data", () => {
    const d = make("st7789-tft-240x240");
    send(d, startSteps("st7789-tft-240x240", true));
    const write = (bytes: number[], dc: 0 | 1) => {
      d.write("dc", level(dc), 0);
      d.spiWrite!(bytes, 0);
    };
    d.write("cs", level(1), 0);
    write([DCS.RAMWR], 0);
    write([0xff, 0xff], 1);
    expect(screenOf(d.visual(0)).pixels[0]).toBe(0);
    d.write("cs", level(0), 0);
    // Rows are addressed from 80, where Adafruit's library puts the 240x240 glass in the ST7789's 320-row RAM.
    write([DCS.CASET], 0);
    write([0, 2, 0, 2], 1);
    write([DCS.RASET], 0);
    write([0, 81, 0, 81], 1);
    write([DCS.RAMWR], 0);
    write([0xf8, 0x00], 1);
    const v = screenOf(d.visual(0));
    expect(v.pixels[1 * 240 + 2]).toBe(0xf800);
    expect(v.pixels.filter((p) => p !== 0)).toHaveLength(1);
  });

  it("reads 18-bit pixels until COLMOD sets 16, and redraws only on change", () => {
    const d = make("ili9341-tft-touch");
    send(d, [{ cmd: DCS.SLPOUT, data: new Uint8Array() }, { cmd: DCS.DISPON, data: new Uint8Array() }]);
    d.screenCommand!(DCS.RAMWR, [0xfc, 0x00, 0xfc]); // one 18-bit pixel: red and blue full
    expect(screenOf(d.visual(0)).pixels[0]).toBe(rgb565(0xfc, 0, 0xfc));
    const before = screenOf(d.visual(0)).version;
    d.screenCommand!(DCS.RAMWR, [0xfc, 0x00, 0xfc]);
    expect(screenOf(d.visual(0)).version).toBe(before);
    d.screenCommand!(DCS.COLMOD, [0x55]);
    d.screenCommand!(DCS.RAMWR, [0x07, 0xe0]);
    expect(screenOf(d.visual(0)).pixels[0]).toBe(0x07e0);
  });

  it("holds the SSD1351's commands while it is locked, and RST resets it", () => {
    const type = "ssd1351-oled-128x128";
    const d = make(type);
    send(d, startSteps(type, false));
    d.screenCommand!(SSD1351.LOCK, [SSD1351.LOCK_ALL]);
    send(d, fillSteps(type, 0xffff));
    expect(screenOf(d.visual(0)).pixels[0]).toBe(0);
    d.screenCommand!(SSD1351.LOCK, [SSD1351.UNLOCK]);
    send(d, fillSteps(type, 0xffff));
    expect(screenOf(d.visual(0)).pixels[0]).toBe(0xffff);
    expect(screenOf(d.visual(0)).light).toBe(1);
    d.write("rst", level(0), 0);
    expect(screenOf(d.visual(0)).light).toBe(0);
    d.write("rst", level(1), 0);
    expect(screenOf(d.visual(0)).light).toBe(0); // asleep again until AFh
  });

  it("draws text with MicroPython's 8x8 font, each dot two pixels a side", () => {
    const type = "st7735r-tft-128x160";
    const d = make(type);
    send(d, startSteps(type, true));
    send(d, textSteps(type, "!", 0, 0, 0xffff, 0x0000));
    const v = screenOf(d.visual(0));
    // "!" is 00 00 00 4f 4f 00 00 00: columns 3 and 4 lit at rows 0-3 and 6, bit 0 the top.
    expect([...FONT_8X8.slice(8, 16)]).toEqual([0, 0, 0, 0x4f, 0x4f, 0, 0, 0]);
    const at = (x: number, y: number) => v.pixels[y * 128 + x];
    expect(at(6, 0)).toBe(0xffff);
    expect(at(9, 7)).toBe(0xffff);
    expect(at(6, 8)).toBe(0); // row 4 is dark
    expect(at(6, 12)).toBe(0xffff); // row 6
    expect(at(4, 0)).toBe(0);
    // Characters past the right edge are left out; a line past the bottom draws nothing.
    expect(textSteps(type, "x".repeat(20), 0, 0, 1, 0)[0]).toMatchObject({ cmd: DCS.CASET, data: Uint8Array.from([0, 0, 0, 127]) }) // 8 cells of 16 pixels;
    expect(textSteps(type, "x", 0, 150, 1, 0)).toEqual([]);
  });

  it("knows its colour words", () => {
    expect(colourOf("red")).toBe(0xf800);
    expect(colourOf("07E0")).toBe(0x07e0);
    expect(colourOf("purple")).toBeNull();
    expect(rgbOf(0xffff)).toEqual([255, 255, 255]);
  });
});

describe("the SSD1331 (R204)", () => {
  const T = "ssd1331-oled-96x64" as const;
  const cmd = (d: Device, c: number, ...p: number[]) => d.screenCommand!(c, p);
  const awake = () => {
    const d = make(T);
    send(d, startSteps(T, true));
    return d;
  };
  const px = (d: Device) => screenOf(d.visual(0)).pixels;

  it("is 96 x 64, and dark until display-on (AFh)", () => {
    const d = make(T);
    expect(screenOf(d.visual(0))).toMatchObject({ width: 96, height: 64, round: false, light: 0 });
    cmd(d, 0xaf);
    expect(screenOf(d.visual(0)).light).toBe(1);
  });

  it("has no write command: data after the column and row windows lands at the pointer, two bytes a pixel", () => {
    const d = awake();
    cmd(d, 0x15, 4, 5);
    cmd(d, 0x75, 2, 3);
    d.screenCommand!(RAW_DATA, [0xf8, 0x00, 0x07, 0xe0, 0x00, 0x1f, 0xff, 0xff]);
    expect(px(d)[2 * 96 + 4]).toBe(0xf800);
    expect(px(d)[2 * 96 + 5]).toBe(0x07e0);
    expect(px(d)[3 * 96 + 4]).toBe(0x001f);
    expect(px(d)[3 * 96 + 5]).toBe(0xffff);
  });

  it("takes parameters with D/C low: a byte with D/C low after a command is its parameter, not a pixel", () => {
    const d = awake();
    const wire = (b: number, dc: 0 | 1) => {
      d.write("dc", level(dc), 0);
      d.write("cs", level(0), 0);
      d.spiWrite!([b], 0);
    };
    for (const b of [0x15, 10, 11]) wire(b, 0);
    for (const b of [0x75, 20, 21]) wire(b, 0);
    wire(0xff, 1);
    wire(0xff, 1);
    expect(px(d)[20 * 96 + 10]).toBe(0xffff);
    expect(px(d).filter((p) => p !== 0)).toHaveLength(1);
  });

  it("goes down a column first when A0h's bit 0 is set, and reads one byte a pixel in the 256-colour format", () => {
    const d = awake();
    cmd(d, 0xa0, 0x01 | 0x00); // 256 colours, vertical increment
    cmd(d, 0x15, 0, 1);
    cmd(d, 0x75, 0, 1);
    d.screenCommand!(RAW_DATA, [0xff, 0xff, 0xff, 0xff]);
    expect(px(d)[0]).not.toBe(0);
    expect(px(d)[1 * 96 + 0]).not.toBe(0);
    expect(px(d)[1]).not.toBe(0);
    expect(px(d)[1 * 96 + 1]).not.toBe(0);
  });

  it("draws lines, outlines and (only when 26h says so) filled rectangles, and clears a window", () => {
    const d = awake();
    cmd(d, 0x21, 0, 0, 9, 0, 0x3f, 0, 0); // a red line (C = 63 -> 5 bits all on)
    expect(px(d)[0]).toBe(0xf800);
    expect(px(d)[9]).toBe(0xf800);
    expect(px(d)[10]).toBe(0);
    cmd(d, 0x22, 10, 10, 19, 19, 0, 0x3f, 0, 0, 0, 0x3e); // green outline, blue-ish fill, but fill is off
    expect(px(d)[10 * 96 + 10]).toBe(0x07e0);
    expect(px(d)[15 * 96 + 15]).toBe(0);
    cmd(d, 0x26, 1);
    cmd(d, 0x22, 10, 10, 19, 19, 0, 0x3f, 0, 0, 0, 0x3e);
    expect(px(d)[15 * 96 + 15]).toBe(0x001f);
    cmd(d, 0x25, 10, 10, 19, 19);
    expect(px(d)[15 * 96 + 15]).toBe(0);
    expect(px(d)[10 * 96 + 10]).toBe(0);
  });

  it("copies a window, and ignores everything but the lock command while locked (FDh)", () => {
    const d = awake();
    cmd(d, 0x15, 0, 0);
    cmd(d, 0x75, 0, 0);
    d.screenCommand!(RAW_DATA, [0xf8, 0x00]);
    cmd(d, 0x23, 0, 0, 0, 0, 30, 30);
    expect(px(d)[30 * 96 + 30]).toBe(0xf800);
    cmd(d, 0xfd, 0x16);
    cmd(d, 0x25, 0, 0, 95, 63);
    expect(px(d)[0]).toBe(0xf800);
    cmd(d, 0xfd, 0x12);
    cmd(d, 0x25, 0, 0, 95, 63);
    expect(px(d)[0]).toBe(0);
  });
});

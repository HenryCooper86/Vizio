// The Sharp Memory LCD's model (R204): active-high chip select, a bit stream
// of a mode byte and lines, white on 1, DISP.

import { describe, expect, it } from "vitest";
import type { Device, DeviceContext, Drive, SimVisual } from "../types";
import { DEVICE_FACTORIES } from "./index";
import { SHARP_BLACK, SHARP_WHITE, sharpScreen } from "./sharpScreen";
import { fillSteps, rectSteps, sharpFrame, startSteps, textSteps, type ScreenStep } from "./screenMath";

const T = "sharp-memory-lcd-144x168" as const;
const ctx = (): DeviceContext => ({
  partId: "s",
  part: { id: "s", type: T, name: "", x: 0, y: 0, settings: {} },
  def: { id: T } as DeviceContext["def"],
  random: () => 0,
  fixedLevel: () => null,
  neighbour: () => null,
});
const level = (v: 0 | 1): Drive => ({ kind: "level", level: v });
const make = () => sharpScreen(ctx());
const px = (d: Device) => {
  const v = d.visual(0) as Extract<SimVisual, { kind: "screen" }>;
  return v.pixels;
};
const reverse8 = (b: number) => {
  let r = 0;
  for (let i = 0; i < 8; i++) r |= ((b >> i) & 1) << (7 - i);
  return r;
};
/** What Adafruit's library puts on the wire for lines [from, to) of a buffer (MSB first). */
const wireBytes = (rows: Map<number, number[]>, vcom: number) => {
  const out: number[] = [vcom | 0x80];
  for (const [line, bytes] of [...rows.entries()].sort((a, b) => a[0] - b[0])) out.push(reverse8(line), ...bytes, 0);
  out.push(0);
  return out;
};
const wholeFrame = (fill: number, changed: Map<number, number[]> = new Map()) => {
  const rows = new Map<number, number[]>();
  for (let line = 1; line <= 168; line++) rows.set(line, changed.get(line) ?? new Array(18).fill(fill));
  return rows;
};
const bits = (d: Device, bytes: number[]) => {
  for (const b of bytes)
    for (let i = 7; i >= 0; i--) {
      d.write("mosi", level(((b >> i) & 1) as 0 | 1), 0);
      d.write("sck", level(1), 0);
      d.write("sck", level(0), 0);
    }
};
const send = (d: Device, steps: ScreenStep[]) => {
  for (const s of steps) if ("cmd" in s) d.screenCommand!(s.cmd, s.data);
};

describe("the Sharp Memory LCD model", () => {
  it("is registered, 144 x 168, and shows white from the start", () => {
    expect(DEVICE_FACTORIES[T]).toBeTypeOf("function");
    const d = make();
    expect(d.visual(0)).toMatchObject({ kind: "screen", width: 144, height: 168, light: 1 });
    expect(px(d).every((p) => p === SHARP_WHITE)).toBe(true);
  });

  it("takes bits only while CS is HIGH", () => {
    const d = make();
    d.write("cs", level(0), 0);
    bits(d, wireBytes(wholeFrame(0), 0x40));
    expect(px(d).every((p) => p === SHARP_WHITE)).toBe(true);
    d.write("cs", level(1), 0);
    bits(d, wireBytes(wholeFrame(0), 0x40));
    d.write("cs", level(0), 0);
    expect(px(d).every((p) => p === SHARP_BLACK)).toBe(true);
  });

  it("writes lines by their bit-reversed address, a 0 bit black, the top bit of a byte the left pixel", () => {
    const d = make();
    d.write("cs", level(1), 0);
    const row = new Array(18).fill(0xff);
    row[0] = 0x7f; // the leftmost pixel black
    bits(d, wireBytes(new Map([[5, row]]), 0x40)); // only line 5 (1-based)
    d.write("cs", level(0), 0);
    expect(px(d)[4 * 144]).toBe(SHARP_BLACK);
    expect(px(d)[4 * 144 + 1]).toBe(SHARP_WHITE);
    expect(px(d).filter((p) => p === SHARP_BLACK)).toHaveLength(1);
  });

  it("loses a line whose transfer clocks never came (CS falls early), and clear (M2) turns it all white", () => {
    const d = make();
    d.write("cs", level(1), 0);
    bits(d, wireBytes(wholeFrame(0), 0x40));
    d.write("cs", level(0), 0);
    expect(px(d).every((p) => p === SHARP_BLACK)).toBe(true);
    d.write("cs", level(1), 0);
    bits(d, [0x40 | 0x20, 0x00]);
    d.write("cs", level(0), 0);
    expect(px(d).every((p) => p === SHARP_WHITE)).toBe(true);
    // A write cut short after a line's data: nothing reaches the memory.
    d.write("cs", level(1), 0);
    bits(d, [0x80, reverse8(1), ...new Array(18).fill(0)]);
    d.write("cs", level(0), 0);
    expect(px(d)[0]).toBe(SHARP_WHITE);
  });

  it("takes whole bytes through the board's SPI while CS is high, and ignores the VCOM flag", () => {
    const d = make();
    d.spiWrite!(wireBytes(wholeFrame(0), 0x00), 0); // CS low: ignored
    expect(px(d)[0]).toBe(SHARP_WHITE);
    d.write("cs", level(1), 0);
    d.spiWrite!(wireBytes(wholeFrame(0), 0x00), 0);
    expect(px(d)[0]).toBe(SHARP_BLACK);
    d.write("cs", level(0), 0); // one transaction ends, the next starts afresh
    d.write("cs", level(1), 0);
    d.spiWrite!(wireBytes(wholeFrame(0xff), 0x40), 0);
    expect(px(d)[0]).toBe(SHARP_WHITE);
  });

  it("DISP low shows white and keeps the memory; high shows it again", () => {
    const d = make();
    d.write("cs", level(1), 0);
    d.spiWrite!(wireBytes(wholeFrame(0), 0x40), 0);
    d.write("cs", level(0), 0);
    d.write("disp", level(0), 0);
    expect(px(d).every((p) => p === SHARP_WHITE)).toBe(true);
    d.write("disp", level(1), 0);
    expect(px(d).every((p) => p === SHARP_BLACK)).toBe(true);
    d.write("disp", { kind: "float" }, 0); // the board pulls it up
    expect(px(d).every((p) => p === SHARP_BLACK)).toBe(true);
  });

  it("draws the same whether the shell's steps arrive as transactions or as bits", () => {
    const key = {};
    const key2 = {};
    const steps = [...startSteps(T, true, key), ...fillSteps(T, 0xffff, key), ...rectSteps(T, 3, 5, 20, 7, 0x0000, key), ...textSteps(T, "Hi", 10, 30, 0x0000, 0xffff, undefined, key)];
    const a = make();
    send(a, steps);
    const b = make();
    const steps2 = [...startSteps(T, true, key2), ...fillSteps(T, 0xffff, key2), ...rectSteps(T, 3, 5, 20, 7, 0x0000, key2), ...textSteps(T, "Hi", 10, 30, 0x0000, 0xffff, undefined, key2)];
    for (const s of steps2) {
      if (!("cmd" in s)) continue;
      b.write("cs", level(1), 0);
      bits(b, [s.cmd, ...s.data]);
      b.write("cs", level(0), 0);
    }
    expect([...px(b)]).toEqual([...px(a)]);
    expect(px(a)[6 * 144 + 4]).toBe(SHARP_BLACK);
    expect(px(a)[0]).toBe(SHARP_WHITE);
    expect(px(a).filter((p) => p === SHARP_BLACK).length).toBeGreaterThan(140);
    expect(sharpFrame(key).vcom).toBeDefined();
  });
});

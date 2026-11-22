import { describe, expect, it } from "vitest";
import { getPart } from "../../parts/catalog";
import { noiseFor } from "../noise";
import type { DeviceContext, Level } from "../types";
import { bh1750, BH1750_OP, BH1750_SIM_LUX } from "./bh1750";
import { luxPython, luxReading } from "./bh1750Math";

const ctx = (seed = "d", fixed: Record<string, Level> = {}): DeviceContext => ({
  partId: "w",
  part: { id: "w", type: "bh1750", name: "", x: 0, y: 0, settings: {} },
  def: getPart("bh1750")!,
  random: noiseFor(seed, "w"),
  fixedLevel: (pin) => fixed[pin] ?? null,
  neighbour: () => null,
});

const word = (m: ReturnType<typeof bh1750>, t = 1) => {
  const [hi, lo] = m.i2c!.read(2, undefined, t);
  return (hi << 8) | lo;
};

describe("BH1750", () => {
  it("answers at 0x23; ADDR at a supply moves it to 0x5C, ADDR at ground or open stays", () => {
    expect(bh1750(ctx()).i2c!.address).toBe(0x23);
    expect(bh1750(ctx("d", { addr: 0 })).i2c!.address).toBe(0x23);
    expect(bh1750(ctx("d", { addr: 1 })).i2c!.address).toBe(0x5c);
  });

  it("starts in power down with a zero data register", () => {
    const m = bh1750(ctx());
    expect(word(m)).toBe(0);
  });

  it("continuous H-resolution: the count is the lux times 1.2", () => {
    const m = bh1750(ctx());
    m.i2c!.write([BH1750_OP.contHigh], 0);
    for (const lux of [0, 100, 300, 9000]) {
      m.setScene("illuminance", lux);
      expect(Math.abs(word(m, lux + 1) / 1.2 - lux), String(lux)).toBeLessThan(1);
    }
    // 0b10000011_10010000 / 1.2 = 28067 lx, the note's worked example.
    expect(Math.round(0b1000001110010000 / 1.2)).toBe(28067);
  });

  it("a dark sensor reads exactly 0", () => {
    const m = bh1750(ctx());
    m.setScene("illuminance", 0);
    m.i2c!.write([BH1750_OP.contHigh], 0);
    expect(word(m)).toBe(0);
  });

  it("H-resolution mode 2 has a 2^-1 low bit: the count is twice as large, lux = count / 2 / 1.2", () => {
    const m = bh1750(ctx());
    m.setScene("illuminance", 100);
    m.i2c!.write([BH1750_OP.contHigh2], 0);
    expect(Math.abs(word(m) / 2 / 1.2 - 100)).toBeLessThan(1);
    expect(word(m, 2)).toBeGreaterThan(200);
  });

  it("L-resolution mode steps in 4 lx", () => {
    const m = bh1750(ctx());
    m.setScene("illuminance", 101);
    m.i2c!.write([BH1750_OP.contLow], 0);
    expect(Math.abs(word(m) / 1.2 - 100)).toBeLessThan(1);
  });

  it("one-time modes take one result and fall back to power down: a later light change is not seen", () => {
    const m = bh1750(ctx());
    m.setScene("illuminance", 200);
    m.i2c!.write([BH1750_OP.onceHigh], 0);
    const first = word(m, 1);
    m.setScene("illuminance", 5000);
    expect(word(m, 2)).toBe(first);
    m.i2c!.write([BH1750_OP.onceHigh], 3); // a new command measures again
    expect(Math.abs(word(m, 4) / 1.2 - 5000)).toBeLessThan(1);
  });

  it("continuous mode follows the knob; power down stops it; reset clears the data register only when powered", () => {
    const m = bh1750(ctx());
    m.i2c!.write([BH1750_OP.contHigh], 0);
    m.setScene("illuminance", 400);
    const a = word(m, 1);
    m.setScene("illuminance", 800);
    expect(word(m, 2)).toBeGreaterThan(a);
    m.i2c!.write([BH1750_OP.powerDown], 3);
    m.setScene("illuminance", 10);
    const held = word(m, 4);
    expect(word(m, 5)).toBe(held);
    m.i2c!.write([BH1750_OP.reset], 6); // not acceptable in power down
    expect(word(m, 7)).toBe(held);
    m.i2c!.write([BH1750_OP.powerOn], 8);
    m.i2c!.write([BH1750_OP.reset], 9);
    expect(word(m, 10)).toBe(0);
  });

  it("MTreg changes the sensitivity: 1 / 1.2 * (69 / X) lx per count", () => {
    const m = bh1750(ctx());
    m.setScene("illuminance", 100);
    m.i2c!.write([0b01000_100], 0); // MTreg high bits: 1000_1010 = 138 is twice the default
    m.i2c!.write([0b011_01010], 0);
    m.i2c!.write([BH1750_OP.contHigh], 0);
    expect(Math.abs(word(m) - 240)).toBeLessThan(2); // 100 lx x 1.2 x (138 / 69)
  });

  it("ignores other opcodes and a write's bytes after the first", () => {
    const m = bh1750(ctx());
    m.setScene("illuminance", 100);
    m.i2c!.write([0xff], 0);
    expect(word(m)).toBe(0);
    m.i2c!.write([BH1750_OP.contHigh, BH1750_OP.powerDown], 1);
    expect(word(m, 2)).toBeGreaterThan(100);
  });

  it("a read with a register sends it as the opcode (smbus's block read), and bytes past the two read 0xFF", () => {
    const m = bh1750(ctx());
    m.setScene("illuminance", 100);
    const [hi, lo, extra] = m.i2c!.read(3, BH1750_OP.contHigh, 1);
    expect(Math.abs(((hi << 8) | lo) / 1.2 - 100)).toBeLessThan(1);
    expect(extra).toBe(0xff);
  });

  it("clamps the knob to its span and the count to 16 bits", () => {
    const m = bh1750(ctx());
    m.setScene("illuminance", 1e9);
    expect(m.scene[0]).toMatchObject({ id: "illuminance", value: BH1750_SIM_LUX.max, unit: "lx" });
    m.setScene("illuminance", -5);
    expect(m.scene[0]).toMatchObject({ value: 0 });
    m.setScene("illuminance", Number.NaN);
    expect(m.scene[0]).toMatchObject({ value: 0 });
    m.setScene("illuminance", BH1750_SIM_LUX.max);
    m.i2c!.write([0b01000_111], 0); // MTreg 254 (the most), high bits
    m.i2c!.write([0b011_11110], 0); // and low bits: 10000 lx x 1.2 x (254 / 69) x 2 is far past 16 bits
    m.i2c!.write([BH1750_OP.contHigh2], 0);
    expect(word(m)).toBe(0xffff);
  });

  it("shows its lux as a visual", () => {
    const m = bh1750(ctx());
    m.setScene("illuminance", 123);
    expect(m.visual(0)).toEqual({ kind: "lux", lux: 123 });
  });

  it("luxReading and the Python source take the same steps", () => {
    const m = bh1750(ctx());
    m.setScene("illuminance", 250);
    const lux = luxReading({ write: (b) => m.i2c!.write(b, 1), read: (n, r) => m.i2c!.read(n, r, 1) });
    expect(Math.abs(lux! - 250)).toBeLessThan(1);
    expect(luxReading({ write: () => {}, read: () => [] })).toBeNull();
    for (const api of ["machine", "smbus"] as const) {
      const src = luxPython(api, "").join("\n");
      expect(src).toContain(api === "machine" ? "\\x10" : "0x10");
      expect(src).toContain("0x5C");
      expect(src).toContain("/ 1.2");
    }
  });
});

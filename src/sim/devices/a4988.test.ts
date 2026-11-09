import { describe, expect, it } from "vitest";
import { getPart } from "../../parts/catalog";
import type { Device, DeviceContext, Level } from "../types";
import { a4988 } from "./a4988";

const ctx = (fixed: Record<string, Level> = {}): DeviceContext => ({
  partId: "a",
  part: { id: "a", type: "a4988", name: "", x: 0, y: 0, settings: {} },
  def: getPart("a4988")!,
  random: () => 0,
  fixedLevel: (pin) => fixed[pin] ?? null,
  neighbour: () => null,
});
const hi = { kind: "level" as const, level: 1 as const };
const lo = { kind: "level" as const, level: 0 as const };
const steps = (d: Device, n: number) => {
  for (let i = 0; i < n; i++) {
    d.write("step", hi, i);
    d.write("step", lo, i);
  }
};

describe("A4988", () => {
  it("counts STEP rising edges at 1.8° each, full step by default; DIR sets the sign", () => {
    const d = a4988(ctx());
    expect(d.rotor!(0)).toBe(0);
    d.write("dir", hi, 0);
    steps(d, 10);
    expect(d.rotor!(0)).toBeCloseTo(18);
    d.write("dir", lo, 0);
    steps(d, 4);
    expect(d.rotor!(0)).toBeCloseTo(10.8);
    // A held level is one edge, not many.
    d.write("step", hi, 0);
    d.write("step", hi, 0);
    expect(d.rotor!(0)).toBeCloseTo(9);
  });

  it("EN high, SLP low or RST low stops the rotor", () => {
    for (const pin of ["en", "slp", "rst"]) {
      const d = a4988(ctx());
      d.write("dir", hi, 0);
      d.write(pin, pin === "en" ? hi : lo, 0);
      steps(d, 5);
      expect(d.rotor!(0)).toBe(0);
      expect(d.visual(0)).toEqual({ kind: "driver", channels: [0] });
    }
  });

  it("EN tied to a supply disables it; RST tied to GND holds it in reset", () => {
    const cases: Record<string, Level>[] = [{ en: 1 }, { rst: 0 }];
    for (const fixed of cases) {
      const d = a4988(ctx(fixed));
      steps(d, 3);
      expect(d.rotor!(0)).toBe(0);
    }
  });

  it("MS1–MS3 set the microstep (datasheet Table 1)", () => {
    const cases: [Record<string, 0 | 1>, number][] = [
      [{ ms1: 1, ms2: 0, ms3: 0 }, 2],
      [{ ms1: 0, ms2: 1, ms3: 0 }, 4],
      [{ ms1: 1, ms2: 1, ms3: 0 }, 8],
      [{ ms1: 1, ms2: 1, ms3: 1 }, 16],
    ];
    for (const [ms, per] of cases) {
      const d = a4988(ctx());
      d.write("dir", hi, 0);
      for (const [pin, l] of Object.entries(ms)) d.write(pin, l ? hi : lo, 0);
      steps(d, per);
      expect(d.rotor!(0)).toBeCloseTo(1.8);
    }
  });

  it("a pwm on STEP steps at its frequency as time passes", () => {
    const d = a4988(ctx());
    d.write("dir", hi, 0);
    d.write("step", { kind: "pwm", freqHz: 200, duty: 0.5 }, 0);
    d.tick(500, 500);
    expect(d.rotor!(500)).toBeCloseTo(180);
    expect(d.visual(500)).toEqual({ kind: "driver", channels: [1] });
  });
});

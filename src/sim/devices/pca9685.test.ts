// The PCA9685 against NXP's data sheet (Rev. 4): power-on registers, sleep,
// PRE_SCALE, the 12-bit counts, full on / full off, ALL_LED, auto-increment
// and OE. A fake net on every output records the drive the chip pushes.

import { describe, expect, it } from "vitest";
import { getPart } from "../../parts/catalog";
import type { Device, DeviceContext, Drive, Level } from "../types";
import { pca9685 } from "./pca9685";
import { MODE1_RUN, MODE1_SETUP, OSC_HZ, SERVO_PRESCALE, countsFor, freqOf, prescaleFor, pulseUsOf } from "./pca9685Math";

function chip(fixed: Record<string, Level> = {}) {
  const got = new Map<string, Drive>(); // output pin -> last drive pushed
  const listener = (pin: string): Device => ({
    type: "probe",
    partId: `probe-${pin}`,
    scene: [],
    setScene() {},
    write: (_p, d) => void got.set(pin, d),
    read: () => null,
    tick() {},
    visual: () => ({ kind: "none" }),
  });
  const probes = new Map<string, Device>();
  const ctx: DeviceContext = {
    partId: "pca",
    part: { id: "pca", type: "pca9685", name: "", x: 0, y: 0, settings: {} },
    def: getPart("pca9685")!,
    random: () => 0,
    fixedLevel: (pin) => fixed[pin] ?? null,
    neighbour(pin, want) {
      if (!/^pwm\d+$/.test(pin)) return null;
      const p = probes.get(pin) ?? listener(pin);
      probes.set(pin, p);
      return !want || want(p) ? { device: p, pin: "signal" } : null;
    },
  };
  const d = pca9685(ctx);
  const i2c = d.i2c!;
  const w = (...bytes: number[]) => i2c.write(bytes, 0);
  const r = (reg: number, n = 1) => i2c.read(n, reg, 0);
  const wake = (prescale = SERVO_PRESCALE) => {
    w(0x00, MODE1_SETUP);
    w(0xfe, prescale);
    w(0x00, MODE1_RUN);
  };
  /** Channel n's ON and OFF counts, written with auto-increment. */
  const counts = (n: number, on: number, off: number) => w(0x06 + 4 * n, on & 0xff, on >> 8, off & 0xff, off >> 8);
  const out = (n: number) => got.get(`pwm${n}`) ?? { kind: "level", level: 0 };
  const widthUs = (n: number) => {
    const dr = out(n);
    return dr.kind === "pwm" ? (dr.duty / dr.freqHz) * 1e6 : null;
  };
  return { d, i2c, w, r, wake, counts, out, widthUs };
}

describe("PCA9685 registers", () => {
  it("powers on as the data sheet says: MODE1 0x11, MODE2 0x04, every LEDn full off, PRE_SCALE 0x1E, at 0x40", () => {
    const { d, r } = chip();
    expect(d.i2c!.address).toBe(0x40);
    expect(r(0x00)).toEqual([0x11]);
    expect(r(0x01)).toEqual([0x04]);
    // SUBADR1 0xE2; with no auto-increment yet a four-byte read reads it four times.
    expect(r(0x02, 4)).toEqual([0xe2, 0xe2, 0xe2, 0xe2]);
    expect(r(0x05)).toEqual([0xe0]);
    for (let n = 0; n < 16; n++) {
      expect(r(0x06 + 4 * n)).toEqual([0]);
      expect(r(0x09 + 4 * n)).toEqual([0x10]);
    }
    expect(r(0xfe)).toEqual([0x1e]);
    // ALL_LED_* are write only; reserved registers read 0.
    expect(r(0xfa)).toEqual([0]);
    expect(r(0x50)).toEqual([0]);
    expect(d.visual(0)).toEqual({ kind: "pwm", channels: Array(16).fill(0), freqHz: null });
  });

  it("asleep (the power-on state) no output is driven; waking runs the counts already written", () => {
    const { w, counts, out, wake } = chip();
    w(0x00, 0x31); // asleep, with auto-increment
    counts(0, 0, 307);
    expect(out(0)).toEqual({ kind: "level", level: 0 });
    wake();
    expect(out(0)).toMatchObject({ kind: "pwm", duty: 307 / 4096 });
    w(0x00, 0x31); // asleep again
    expect(out(0)).toEqual({ kind: "level", level: 0 });
  });

  it("PRE_SCALE is written only while SLEEP is set, and never below 3", () => {
    const { w, r, wake } = chip();
    w(0x00, 0x21); // awake
    w(0xfe, 50);
    expect(r(0xfe)).toEqual([0x1e]);
    w(0x00, 0x31);
    w(0xfe, 50);
    expect(r(0xfe)).toEqual([50]);
    w(0xfe, 1);
    expect(r(0xfe)).toEqual([3]);
    wake(200);
    expect(r(0xfe)).toEqual([200]);
  });

  it("the frequency follows Equation 1 for the 25 MHz oscillator", () => {
    expect(prescaleFor(200)).toBe(0x1e); // the data sheet's worked example
    expect(prescaleFor(50)).toBe(121);
    expect(freqOf(3)).toBeCloseTo(1526, 0); // "1526 Hz if the PRE_SCALE register is set 0x03"
    expect(freqOf(255)).toBeCloseTo(24, 0); // "24 Hz if the PRE_SCALE register is set 0xFF"
    expect(prescaleFor(5000)).toBe(3); // forced to at least 3
    const { wake, counts, out } = chip();
    for (const p of [3, 30, 121, 255]) {
      wake(p);
      counts(0, 0, 2048);
      expect(out(0)).toEqual({ kind: "pwm", freqHz: OSC_HZ / (4096 * (p + 1)), duty: 0.5 });
    }
  });

  it("a channel's pulse is (OFF - ON) mod 4096 counts of the period: at 50 Hz, 307 counts is 1498 µs", () => {
    const { wake, counts, widthUs } = chip();
    wake();
    counts(3, 0, 307);
    expect(widthUs(3)).toBeCloseTo(pulseUsOf(307, 121), 6);
    expect(widthUs(3)).toBeCloseTo(1498.16, 2);
    // A delayed start: the same width from ON 1000 to OFF 1307.
    counts(3, 1000, 1307);
    expect(widthUs(3)).toBeCloseTo(1498.16, 2);
    // OFF before ON wraps through the end of the period: ON 4000, OFF 211 is 307 counts.
    counts(3, 4000, 211);
    expect(widthUs(3)).toBeCloseTo(1498.16, 2);
    // Equal ON and OFF counts give no high time.
    counts(3, 100, 100);
    expect(widthUs(3)).toBeNull();
    expect(countsFor(1500)).toBe(307);
    expect(countsFor(1000)).toBe(205);
    expect(countsFor(2000)).toBe(410);
  });

  it("full on (ON_H bit 4) holds the output high; full off (OFF_H bit 4) wins over it", () => {
    const { w, wake, out, r } = chip();
    wake();
    w(0x06, 0, 0x10, 0, 0); // full on, OFF_H cleared
    expect(out(0)).toEqual({ kind: "level", level: 1 });
    w(0x06, 0, 0x10, 0, 0x10); // both: full off takes precedence
    expect(out(0)).toEqual({ kind: "level", level: 0 });
    // Bits 7:5 of the H registers are read-only 0.
    w(0x07, 0xff);
    expect(r(0x07)).toEqual([0x1f]);
  });

  it("ALL_LED_* load every channel's registers", () => {
    const { w, wake, out, r } = chip();
    wake();
    w(0xfa, 0, 0, 0x33, 0x01); // ON 0, OFF 307 for all sixteen
    for (let n = 0; n < 16; n++) expect(out(n)).toMatchObject({ kind: "pwm", duty: 307 / 4096 });
    expect(r(0x06 + 4 * 15, 4)).toEqual([0, 0, 0x33, 0x01]);
    w(0xfd, 0x10); // ALL_LED_OFF_H full off: an orderly shutdown
    for (let n = 0; n < 16; n++) expect(out(n)).toEqual({ kind: "level", level: 0 });
  });

  it("auto-increment: on, a write runs on through the registers (0x45 wraps to MODE1); off, it keeps writing one register", () => {
    const { w, r } = chip();
    // AI off (power-on): four bytes into LED0_ON_L land in LED0_ON_L, the last one stays.
    w(0x06, 1, 2, 3, 4);
    expect(r(0x06)).toEqual([4]);
    expect(r(0x07)).toEqual([0]);
    w(0x00, 0x31); // AI on (asleep)
    w(0x06, 1, 2, 3, 4);
    expect(r(0x06, 4)).toEqual([1, 2, 3, 4]);
    // Past LED15_OFF_H (0x45) the pointer is MODE1.
    expect(r(0x45, 3)).toEqual([0x10, 0x31, 0x04]);
    // 0xFA..0xFE and then MODE1.
    expect(r(0xfe, 2)).toEqual([0x1e, 0x31]);
  });

  it("RESTART reads 1 after sleeping with a channel running; writing 1 clears it", () => {
    const { w, r, wake, counts } = chip();
    wake();
    counts(0, 0, 307);
    w(0x00, 0x31);
    expect(r(0x00)[0] & 0x80).toBe(0x80);
    w(0x00, 0x31 | 0x80);
    expect(r(0x00)[0] & 0x80).toBe(0);
  });

  it("OE driven high disables the outputs (low with OUTNE 00, high-impedance with 1x); low enables them again", () => {
    const { d, w, wake, counts, out } = chip();
    wake();
    counts(0, 0, 307);
    d.write("oe", { kind: "level", level: 1 }, 0);
    expect(out(0)).toEqual({ kind: "level", level: 0 });
    w(0x01, 0x06); // OUTNE 10: high-impedance
    expect(out(0)).toEqual({ kind: "float" });
    d.write("oe", { kind: "level", level: 0 }, 0);
    expect(out(0)).toMatchObject({ kind: "pwm", duty: 307 / 4096 });
    // INVRT inverts while OE is low.
    w(0x01, 0x14);
    expect(out(0)).toMatchObject({ kind: "pwm", duty: 1 - 307 / 4096 });
  });

  it("OE tied to a supply keeps every output off", () => {
    const { wake, counts, out, d } = chip({ oe: 1 });
    wake();
    counts(0, 0, 307);
    expect(out(0)).toEqual({ kind: "level", level: 0 });
    expect(d.visual(0)).toMatchObject({ kind: "pwm", channels: Array(16).fill(0) });
  });
});

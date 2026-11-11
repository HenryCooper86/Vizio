import { describe, expect, it } from "vitest";
import { getPart } from "../../parts/catalog";
import { noiseFor } from "../noise";
import type { DeviceContext, Level } from "../types";
import { bme280, BME280_RANGE } from "./bme280";
import { TRIMMING, compensate, parseTrimming, readClimate, rawFor, trimmingBytes } from "./bme280Math";

const ctx = (seed = "d", fixed: Record<string, Level> = {}): DeviceContext => ({
  partId: "w",
  part: { id: "w", type: "bme280", name: "", x: 0, y: 0, settings: {} },
  def: getPart("bme280")!,
  random: noiseFor(seed, "w"),
  fixedLevel: (pin) => fixed[pin] ?? null,
  neighbour: () => null,
});

/** A BME280 set to ctrl_hum / ctrl_meas, read back through the data registers and the chip's own trimming words. */
function measureWith(m: ReturnType<typeof bme280>, ctrlHum: number, ctrlMeas: number, t = 1) {
  m.i2c!.write([0xf2, ctrlHum], t);
  m.i2c!.write([0xf4, ctrlMeas], t);
  const trim = parseTrimming(m.i2c!.read(26, 0x88, t), m.i2c!.read(7, 0xe1, t));
  const d = m.i2c!.read(8, 0xf7, t);
  const p = (d[0] << 12) | (d[1] << 4) | (d[2] >> 4);
  const tt = (d[3] << 12) | (d[4] << 4) | (d[5] >> 4);
  const h = (d[6] << 8) | d[7];
  return { d, c: compensate(trim, tt, p, h) };
}

describe("BME280", () => {
  it("answers 0x60 in the id register at 0x77; SDO to ground moves it to 0x76", () => {
    const m = bme280(ctx());
    expect(m.i2c!.address).toBe(0x77);
    expect(m.i2c!.read(1, 0xd0, 0)).toEqual([0x60]);
    expect(bme280(ctx("d", { sdo: 0 })).i2c!.address).toBe(0x76);
    expect(bme280(ctx("d", { sdo: 1 })).i2c!.address).toBe(0x77);
  });

  it("holds the trimming words where Table 16 puts them, read only", () => {
    const m = bme280(ctx());
    const { low, high } = trimmingBytes();
    expect(m.i2c!.read(26, 0x88, 0)).toEqual(low);
    expect(m.i2c!.read(7, 0xe1, 0)).toEqual(high);
    expect(parseTrimming(low, high)).toEqual(TRIMMING);
    m.i2c!.write([0x88, 0xff, 0xff], 0);
    m.i2c!.write([0xd0, 0x00], 0);
    expect(m.i2c!.read(2, 0x88, 0)).toEqual(low.slice(0, 2));
    expect(m.i2c!.read(1, 0xd0, 0)).toEqual([0x60]);
  });

  it("starts in sleep mode with the reset values in every register", () => {
    const m = bme280(ctx());
    expect(m.i2c!.read(4, 0xf2, 0)).toEqual([0, 0, 0, 0]); // ctrl_hum, status, ctrl_meas, (0xF5 below)
    expect(m.i2c!.read(8, 0xf7, 0)).toEqual([0x80, 0, 0, 0x80, 0, 0, 0x80, 0]);
    // Sleeping, the data registers stay put whatever the world does.
    m.setScene("temperature", 30);
    expect(m.i2c!.read(8, 0xf7, 5)).toEqual([0x80, 0, 0, 0x80, 0, 0, 0x80, 0]);
  });

  it("a forced write takes one measurement and returns to sleep", () => {
    const m = bme280(ctx());
    m.i2c!.write([0xf2, 0x01], 1);
    m.i2c!.write([0xf4, 0x25], 1); // x1, x1, forced
    expect(m.i2c!.read(1, 0xf4, 1)).toEqual([0x24]); // mode bits back to 00
    const first = m.i2c!.read(8, 0xf7, 1);
    expect(first).not.toEqual([0x80, 0, 0, 0x80, 0, 0, 0x80, 0]);
    // The measurement is kept: the world moving does not change it until the next forced write.
    m.setScene("temperature", 60);
    expect(m.i2c!.read(8, 0xf7, 9)).toEqual(first);
    m.i2c!.write([0xf4, 0x26], 10); // mode 10 is forced too
    expect(m.i2c!.read(8, 0xf7, 10)).not.toEqual(first);
    expect(m.i2c!.read(1, 0xf4, 10)).toEqual([0x24]);
  });

  it("normal mode keeps measuring, one sample per moment", () => {
    const m = bme280(ctx());
    m.i2c!.write([0xf2, 0x01], 0);
    m.i2c!.write([0xf4, 0x27], 0);
    expect(m.i2c!.read(1, 0xf4, 1)).toEqual([0x27]);
    const a = m.i2c!.read(8, 0xf7, 1);
    expect(m.i2c!.read(8, 0xf7, 1)).toEqual(a); // same moment, same sample
    m.setScene("humidity", 80);
    const b = m.i2c!.read(8, 0xf7, 1);
    expect(b[6] * 256 + b[7]).toBeGreaterThan(a[6] * 256 + a[7]); // a knob shows in the very next read
  });

  it("ctrl_hum takes effect only with the next ctrl_meas write", () => {
    const m = bme280(ctx());
    m.i2c!.write([0xf4, 0x25], 1); // humidity still skipped
    expect(m.i2c!.read(2, 0xfd, 1)).toEqual([0x80, 0x00]);
    m.i2c!.write([0xf2, 0x01], 2); // written, but not yet latched
    expect(m.i2c!.read(2, 0xfd, 2)).toEqual([0x80, 0x00]);
    m.i2c!.write([0xf4, 0x25], 3);
    expect(m.i2c!.read(2, 0xfd, 3)).not.toEqual([0x80, 0x00]);
  });

  it("a skipped channel reads its reset value, the others measure", () => {
    const m = bme280(ctx());
    m.i2c!.write([0xf2, 0x00], 0); // humidity skipped
    m.i2c!.write([0xf4, 0b001_000_01], 0); // temperature x1, pressure skipped
    const d = m.i2c!.read(8, 0xf7, 0);
    expect(d.slice(0, 3)).toEqual([0x80, 0, 0]);
    expect(d.slice(6)).toEqual([0x80, 0]);
    expect(d.slice(3, 6)).not.toEqual([0x80, 0, 0]);
  });

  it("the resolution is 16 + (osrs - 1) bits without the filter, 20 with it", () => {
    const x1 = bme280(ctx());
    const a = measureWith(x1, 0x01, 0b001_001_01).d;
    expect(a[2] & 0xf0).toBe(0); // 16 bits: the xlsb nibble is zero
    expect(a[2]).toBe(0);
    const x16 = bme280(ctx("e"));
    const hi = measureWith(x16, 0x01, 0b101_101_01).d;
    expect((hi[2] | hi[5]) & 0xf0).not.toBe(0); // 20 bits, with this seed some of the low nibble is set
  });

  it("the soft reset (0xB6) restores the power-on state; other values do nothing", () => {
    const m = bme280(ctx());
    m.i2c!.write([0xf2, 0x03], 0);
    m.i2c!.write([0xf5, 0xa0], 0);
    m.i2c!.write([0xf4, 0x25], 0);
    m.i2c!.write([0xe0, 0x00], 0);
    expect(m.i2c!.read(1, 0xf5, 0)).toEqual([0xa0]);
    expect(m.i2c!.read(1, 0xf2, 0)).toEqual([0x03]);
    m.i2c!.write([0xe0, 0xb6], 0);
    expect(m.i2c!.read(1, 0xe0, 0)).toEqual([0]);
    expect(m.i2c!.read(1, 0xf2, 0)).toEqual([0]);
    expect(m.i2c!.read(1, 0xf4, 0)).toEqual([0]);
    expect(m.i2c!.read(1, 0xf5, 0)).toEqual([0]);
    expect(m.i2c!.read(1, 0xd0, 0)).toEqual([0x60]);
    expect(m.i2c!.read(8, 0xf7, 0)).toEqual([0x80, 0, 0, 0x80, 0, 0, 0x80, 0]);
  });

  it("the knobs: temperature -40..85, humidity 0..100, pressure 300..1100, clamped", () => {
    const m = bme280(ctx());
    expect(m.scene.map((k) => [k.id, k.kind === "range" ? [k.min, k.max, k.value] : null])).toEqual([
      ["temperature", [-40, 85, 22]],
      ["humidity", [0, 100, 45]],
      ["pressure", [300, 1100, 1013]],
    ]);
    m.setScene("temperature", 500);
    m.setScene("humidity", -4);
    m.setScene("pressure", 5);
    m.setScene("pressure", Number.NaN);
    expect(m.visual(0)).toEqual({ kind: "climate", celsius: 85, humidity: 0, hpa: 300 });
    m.setScene("humidity", "lots");
    expect(m.visual(0)).toMatchObject({ humidity: 0 });
  });

  // The forward compensation of the raw registers, with the trimming words read
  // from the chip, gives the knobs back. Through the device the readings carry its
  // noise (up to 0.05 degC, 0.2 %RH, 0.05 hPa), so the tolerance there is the noise
  // plus 0.01 degC / 0.05 %RH / 0.02 hPa for the raw words' steps at x16; the
  // inversion alone (next test) is held to the raw words' step.
  const CASES: [number, number, number][] = [
    [-40, 0, 300],
    [-40, 100, 1100],
    [85, 100, 300],
    [85, 0, 1100],
    [22, 45, 1013],
    [0, 20, 950],
    [37.5, 73, 1040],
    [-12.5, 5, 700],
  ];
  for (const [c, h, p] of CASES) {
    it(`reads back ${c} degC, ${h} %RH, ${p} hPa through the datasheet maths`, () => {
      const m = bme280(ctx("range"));
      m.setScene("temperature", c);
      m.setScene("humidity", h);
      m.setScene("pressure", p);
      const { c: got } = measureWith(m, 0x05, 0b101_101_01);
      expect(Math.abs(got.celsius - c)).toBeLessThan(0.06);
      expect(Math.abs(got.humidity - h)).toBeLessThan(0.25);
      expect(Math.abs(got.pa / 100 - p)).toBeLessThan(0.07);
    });
  }

  it("the inversion alone is exact to the raw words' step: 0.002 degC, 0.01 %RH, 0.005 hPa", () => {
    for (const [c, h, p] of CASES) {
      const raw = rawFor(TRIMMING, c, p, h);
      expect(raw.adcT).toBeGreaterThan(0);
      expect(raw.adcT).toBeLessThan(0x100000);
      expect(raw.adcP).toBeGreaterThan(0);
      expect(raw.adcP).toBeLessThan(0x100000);
      expect(raw.adcH).toBeGreaterThanOrEqual(0);
      expect(raw.adcH).toBeLessThan(0x10000);
      const got = compensate(TRIMMING, raw.adcT, raw.adcP, raw.adcH);
      expect(Math.abs(got.celsius - c)).toBeLessThan(0.002);
      expect(Math.abs(got.humidity - h)).toBeLessThan(0.01);
      expect(Math.abs(got.pa / 100 - p)).toBeLessThan(0.005);
    }
  });

  it("the knob range sweeps monotonically: a warmer, wetter, higher world gives bigger raw words", () => {
    const t = [-40, 0, 40, 85].map((c) => rawFor(TRIMMING, c, 1013, 45).adcT);
    expect(t).toEqual([...t].sort((a, b) => a - b));
    const p = [300, 700, 1013, 1100].map((x) => rawFor(TRIMMING, 22, x, 45).adcP);
    expect(p).toEqual([...p].sort((a, b) => b - a)); // pressure falls with the raw word
    const h = [0, 30, 70, 100].map((x) => rawFor(TRIMMING, 22, 1013, x).adcH);
    expect(h).toEqual([...h].sort((a, b) => a - b));
  });

  it("the host routine reads what the knobs say, to the printed decimal", () => {
    const m = bme280(ctx());
    m.setScene("temperature", 18.5);
    m.setScene("humidity", 61);
    m.setScene("pressure", 998);
    const c = readClimate({ write: (b) => m.i2c!.write(b, 3), read: (n, r) => m.i2c!.read(n, r, 3) })!;
    expect(c.celsius).toBeCloseTo(18.5, 0);
    expect(Math.abs(c.celsius - 18.5)).toBeLessThan(0.15);
    expect(Math.abs(c.humidity - 61)).toBeLessThan(0.5);
    expect(Math.abs(c.hpa - 998)).toBeLessThan(0.1);
    // Nothing answering gives null.
    expect(readClimate({ write: () => {}, read: () => [] })).toBeNull();
  });

  it("noise is seeded: the same design gives the same readings, another seed differs", () => {
    const a = measureWith(bme280(ctx("one")), 1, 0x25).d;
    expect(measureWith(bme280(ctx("one")), 1, 0x25).d).toEqual(a);
    expect(measureWith(bme280(ctx("two")), 1, 0x25).d).not.toEqual(a);
  });

  it("knob ranges are the datasheet's operating range", () => {
    expect([BME280_RANGE.temperature.min, BME280_RANGE.temperature.max]).toEqual([-40, 85]);
    expect([BME280_RANGE.humidity.min, BME280_RANGE.humidity.max]).toEqual([0, 100]);
    expect([BME280_RANGE.pressure.min, BME280_RANGE.pressure.max]).toEqual([300, 1100]);
  });
});

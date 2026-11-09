import { describe, expect, it } from "vitest";
import { getPart } from "../../parts/catalog";
import { noiseFor } from "../noise";
import type { DeviceContext, Level } from "../types";
import { mpu6050 } from "./mpu6050";

const ctx = (seed = "d", fixed: Record<string, Level> = {}): DeviceContext => ({
  partId: "i",
  part: { id: "i", type: "mpu6050-gy521", name: "", x: 0, y: 0, settings: {} },
  def: getPart("mpu6050-gy521")!,
  random: noiseFor(seed, "i"),
  fixedLevel: (pin) => fixed[pin] ?? null,
  neighbour: () => null,
});
const words = (bytes: number[]) => {
  const out: number[] = [];
  for (let i = 0; i < bytes.length; i += 2) {
    const v = (bytes[i] << 8) | bytes[i + 1];
    out.push(v >= 0x8000 ? v - 0x10000 : v);
  }
  return out;
};
const awake = (seed?: string) => {
  const m = mpu6050(ctx(seed));
  m.i2c!.write([0x6b, 0x00], 0);
  return m;
};

describe("MPU-6050", () => {
  it("answers WHO_AM_I with 0x68 at 0x68; AD0 to a supply moves it to 0x69", () => {
    const m = mpu6050(ctx());
    expect(m.i2c!.address).toBe(0x68);
    expect(m.i2c!.read(1, 0x75, 0)).toEqual([0x68]);
    expect(mpu6050(ctx("d", { ad0: 1 })).i2c!.address).toBe(0x69);
  });

  it("starts asleep (PWR_MGMT_1 = 0x40) with zeros in the data registers", () => {
    const m = mpu6050(ctx());
    expect(m.i2c!.read(1, 0x6b, 0)).toEqual([0x40]);
    expect(m.i2c!.read(14, 0x3b, 0)).toEqual(new Array(14).fill(0));
  });

  it("at rest: az ≈ 1 g at 16384 LSB/g, gyro near 0, 25 °C", () => {
    const m = awake();
    const [ax, ay, az, temp, gx, gy, gz] = words(m.i2c!.read(14, 0x3b, 1));
    expect(Math.abs(ax)).toBeLessThanOrEqual(0.02 * 16384 + 1);
    expect(Math.abs(ay)).toBeLessThanOrEqual(0.02 * 16384 + 1);
    expect(Math.abs(az - 16384)).toBeLessThanOrEqual(0.02 * 16384 + 1);
    expect(temp / 340 + 36.53).toBeCloseTo(25, 2);
    for (const g of [gx, gy, gz]) expect(Math.abs(g)).toBeLessThanOrEqual(131 + 1);
  });

  it("at 90° roll gravity moves to y", () => {
    const m = awake();
    m.setScene("roll", 90);
    const [ax, ay, az] = words(m.i2c!.read(6, 0x3b, 1));
    expect(Math.abs(ax)).toBeLessThanOrEqual(330);
    expect(Math.abs(ay - 16384)).toBeLessThanOrEqual(330);
    expect(Math.abs(az)).toBeLessThanOrEqual(330);
    expect(m.visual(0)).toEqual({ kind: "imu", pitch: 0, roll: 90 });
  });

  it("at 90° pitch gravity moves to −x", () => {
    const m = awake();
    m.setScene("pitch", 90);
    const [ax] = words(m.i2c!.read(2, 0x3b, 1));
    expect(Math.abs(ax + 16384)).toBeLessThanOrEqual(330);
  });

  it("reads one sample per moment, so high and low bytes read apart agree", () => {
    const m = awake();
    const burst = m.i2c!.read(2, 0x3b, 5);
    const hi = m.i2c!.read(1, 0x3b, 5);
    const lo = m.i2c!.read(1, undefined, 5);
    expect([...hi, ...lo]).toEqual(burst);
  });

  it("ACCEL_CONFIG ±4 g halves the counts", () => {
    const m = awake();
    m.i2c!.write([0x1c, 0x08], 0);
    const [, , az] = words(m.i2c!.read(6, 0x3b, 1));
    expect(Math.abs(az - 8192)).toBeLessThanOrEqual(0.02 * 8192 + 1);
  });

  it("DEVICE_RESET puts it back to sleep", () => {
    const m = awake();
    m.i2c!.write([0x6b, 0x80], 0);
    expect(m.i2c!.read(1, 0x6b, 0)).toEqual([0x40]);
  });

  it("the same seed gives the same readings", () => {
    const read = (seed: string) => {
      const m = awake(seed);
      return [1, 2, 3].map((t) => m.i2c!.read(14, 0x3b, t));
    };
    expect(read("s")).toEqual(read("s"));
    expect(read("s")).not.toEqual(read("t"));
  });
});

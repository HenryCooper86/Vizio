import { describe, expect, it } from "vitest";
import { getPart } from "../../parts/catalog";
import type { DeviceContext } from "../types";
import { servo } from "./servo";

const ctx = (type: "sg90" | "mg996r"): DeviceContext => ({
  partId: "v",
  part: { id: "v", type, name: "", x: 0, y: 0, settings: {} },
  def: getPart(type)!,
  random: () => 0,
  fixedLevel: () => null,
  neighbour: () => null,
});
/** A 50 Hz pwm whose pulse is `us` microseconds. */
const pulse = (us: number) => ({ kind: "pwm" as const, freqHz: 50, duty: us / 20000 });
const angle = (s: ReturnType<typeof servo>) => {
  const v = s.visual(0);
  return v.kind === "servo" ? v.angle : NaN;
};

describe("servos", () => {
  it("SG90: 1 ms is 0°, 1.5 ms 90°, 2 ms 180° (Kjell's datasheet), clamped", () => {
    const s = servo(ctx("sg90"));
    expect(angle(s)).toBe(90);
    s.write("signal", pulse(1000), 0);
    expect(angle(s)).toBeCloseTo(0);
    s.write("signal", pulse(1500), 0);
    expect(angle(s)).toBeCloseTo(90);
    s.write("signal", pulse(2000), 0);
    expect(angle(s)).toBeCloseTo(180);
    s.write("signal", pulse(2500), 0);
    expect(angle(s)).toBe(180);
    s.write("signal", pulse(500), 0);
    expect(angle(s)).toBe(0);
  });

  it("MG996R: the same 1000–2000 µs as the SG90, so the sketch's attach(1000, 2000) lands on 0–180° (R106)", () => {
    const s = servo(ctx("mg996r"));
    s.write("signal", pulse(1000), 0);
    expect(angle(s)).toBeCloseTo(0);
    s.write("signal", pulse(1500), 0);
    expect(angle(s)).toBeCloseTo(90);
    s.write("signal", pulse(2000), 0);
    expect(angle(s)).toBeCloseTo(180);
  });

  it("a plain level, or a pwm at duty 0, leaves the angle", () => {
    const s = servo(ctx("sg90"));
    s.write("signal", pulse(1250), 0);
    expect(angle(s)).toBeCloseTo(45);
    s.write("signal", { kind: "level", level: 1 }, 0);
    s.write("signal", { kind: "level", level: 0 }, 0);
    s.write("signal", { kind: "pwm", freqHz: 50, duty: 0 }, 0);
    expect(angle(s)).toBeCloseTo(45);
  });
});

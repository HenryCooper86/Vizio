import { describe, expect, it } from "vitest";
import { getPart } from "../../parts/catalog";
import type { DeviceContext } from "../types";
import { led } from "./led";

const ctx: DeviceContext = {
  partId: "l",
  part: { id: "l", type: "led-5mm", name: "", x: 0, y: 0, settings: {} },
  def: getPart("led-5mm")!,
  random: () => 0,
  fixedLevel: () => null,
  neighbour: () => null,
};
const hi = { kind: "level" as const, level: 1 as const };
const lo = { kind: "level" as const, level: 0 as const };
const brightness = (d: ReturnType<typeof led>) => {
  const v = d.visual(0);
  return v.kind === "led" ? v.brightness : NaN;
};

describe("LED with resistor", () => {
  it("is off at power-on and has no scene knobs", () => {
    const d = led(ctx);
    expect(d.visual(0)).toEqual({ kind: "led", brightness: 0 });
    expect(d.scene).toEqual([]);
    expect(d.read("anode", 0)).toBeNull();
  });

  it("is on from a high level and off from a low one", () => {
    const d = led(ctx);
    d.write("anode", hi, 0);
    expect(brightness(d)).toBe(1);
    d.write("anode", lo, 1);
    expect(brightness(d)).toBe(0);
  });

  it("is dimmed by a PWM drive in proportion to its duty", () => {
    const d = led(ctx);
    d.write("anode", { kind: "pwm", freqHz: 490, duty: 0.4 }, 0);
    expect(brightness(d)).toBeCloseTo(0.4, 10);
    d.write("anode", { kind: "pwm", freqHz: 1000, duty: 0.4 }, 0); // the frequency does not matter
    expect(brightness(d)).toBeCloseTo(0.4, 10);
  });

  it("clamps a duty outside 0..1", () => {
    const d = led(ctx);
    d.write("anode", { kind: "pwm", freqHz: 490, duty: 1.7 }, 0);
    expect(brightness(d)).toBe(1);
    d.write("anode", { kind: "pwm", freqHz: 490, duty: -0.3 }, 0);
    expect(brightness(d)).toBe(0);
  });

  it("a released pin (float) or a pulse train lights nothing", () => {
    const d = led(ctx);
    d.write("anode", hi, 0);
    d.write("anode", { kind: "float" }, 1);
    expect(brightness(d)).toBe(0);
  });

  it("ignores the cathode", () => {
    const d = led(ctx);
    d.write("cathode", hi, 0);
    expect(brightness(d)).toBe(0);
  });
});

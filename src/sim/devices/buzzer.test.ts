import { describe, expect, it } from "vitest";
import { getPart } from "../../parts/catalog";
import type { DeviceContext } from "../types";
import { buzzer } from "./buzzer";

const ctx: DeviceContext = {
  partId: "b",
  part: { id: "b", type: "buzzer-ky006", name: "", x: 0, y: 0, settings: {} },
  def: getPart("buzzer-ky006")!,
  random: () => 0,
  fixedLevel: () => null,
  neighbour: () => null,
};
const hz = (d: ReturnType<typeof buzzer>) => {
  const v = d.visual(0);
  return v.kind === "buzzer" ? v.hz : undefined;
};

describe("passive buzzer module", () => {
  it("is silent at power-on and has no scene knobs", () => {
    const d = buzzer(ctx);
    expect(d.visual(0)).toEqual({ kind: "buzzer", hz: null });
    expect(d.scene).toEqual([]);
  });

  it("is silent on a steady level, high or low", () => {
    const d = buzzer(ctx);
    d.write("s", { kind: "level", level: 1 }, 0);
    expect(hz(d)).toBeNull();
    d.write("s", { kind: "level", level: 0 }, 0);
    expect(hz(d)).toBeNull();
  });

  it("sounds at the square wave's frequency", () => {
    const d = buzzer(ctx);
    d.write("s", { kind: "pwm", freqHz: 2000, duty: 0.5 }, 0);
    expect(hz(d)).toBe(2000);
    d.write("s", { kind: "pwm", freqHz: 490, duty: 0.2 }, 1); // analogWrite's wave
    expect(hz(d)).toBe(490);
  });

  it("goes silent again on a level, a release, or a duty of 0 or 1", () => {
    const d = buzzer(ctx);
    for (const off of [
      { kind: "level" as const, level: 0 as const },
      { kind: "float" as const },
      { kind: "pwm" as const, freqHz: 2000, duty: 0 },
      { kind: "pwm" as const, freqHz: 2000, duty: 1 },
      { kind: "pwm" as const, freqHz: 0, duty: 0.5 },
      { kind: "pwm" as const, freqHz: Number.NaN, duty: 0.5 },
    ]) {
      d.write("s", { kind: "pwm", freqHz: 1000, duty: 0.5 }, 0);
      expect(hz(d)).toBe(1000);
      d.write("s", off, 1);
      expect(hz(d)).toBeNull();
    }
  });

  it("ignores the ground pin", () => {
    const d = buzzer(ctx);
    d.write("gnd", { kind: "pwm", freqHz: 1000, duty: 0.5 }, 0);
    expect(hz(d)).toBeNull();
  });
});

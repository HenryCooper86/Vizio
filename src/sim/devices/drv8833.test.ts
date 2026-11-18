import { describe, expect, it } from "vitest";
import { getPart } from "../../parts/catalog";
import type { Device, DeviceContext, Level } from "../types";
import { drv8833 } from "./hBridge";

const ctx = (fixed: Record<string, Level> = {}): DeviceContext => ({
  partId: "d",
  part: { id: "d", type: "drv8833", name: "", x: 0, y: 0, settings: {} },
  def: getPart("drv8833")!,
  random: () => 0,
  fixedLevel: (pin) => fixed[pin] ?? null,
  neighbour: () => null,
});
const hi = { kind: "level" as const, level: 1 as const };
const lo = { kind: "level" as const, level: 0 as const };
const pwm = (duty: number) => ({ kind: "pwm" as const, freqHz: 490, duty });
const set = (d: Device, levels: Record<string, 0 | 1>) => {
  for (const [pin, l] of Object.entries(levels)) d.write(pin, l ? hi : lo, 0);
};
const outs = (d: Device, a: string, b: string) => [d.terminal!(a, 0), d.terminal!(b, 0)];
const awake = () => {
  const d = drv8833(ctx());
  set(d, { slp: 1 });
  return d;
};

describe("DRV8833 (IN/IN control, device logic table)", () => {
  it.each([
    [0, 0, [0, 0]], // coast
    [1, 0, [1, 0]], // forward
    [0, 1, [0, 1]], // reverse
    [1, 1, [0, 0]], // brake
  ] as const)("channel A: AIN1=%i AIN2=%i", (a, b, want) => {
    const d = awake();
    set(d, { ain1: a, ain2: b });
    expect(outs(d, "aout1", "aout2")).toEqual(want);
  });

  it("channel B has its own inputs and outputs, and channel A does not move", () => {
    const d = awake();
    set(d, { bin1: 0, bin2: 1 });
    expect(outs(d, "bout1", "bout2")).toEqual([0, 1]);
    expect(outs(d, "aout1", "aout2")).toEqual([0, 0]);
    expect(d.visual(0)).toMatchObject({ kind: "driver", channels: [0, -1] });
  });

  it("a pwm on one input with the other held low is that direction at the duty", () => {
    const d = awake();
    d.write("ain1", pwm(0.4), 0);
    d.write("ain2", lo, 0);
    expect(outs(d, "aout1", "aout2")).toEqual([0.4, 0]);
    d.write("ain1", lo, 0);
    d.write("ain2", pwm(0.25), 0);
    expect(outs(d, "aout1", "aout2")).toEqual([0, 0.25]);
    expect(d.visual(0)).toMatchObject({ kind: "driver", channels: [-0.25, 0] });
  });

  it("a pwm on one input with the other held high is the other direction at one less the duty", () => {
    const d = awake();
    d.write("ain1", pwm(0.25), 0);
    d.write("ain2", hi, 0);
    const [o1, o2] = outs(d, "aout1", "aout2");
    expect(o1).toBe(0);
    expect(o2).toBeCloseTo(0.75, 9);
    d.write("ain1", lo, 0);
    d.write("ain2", pwm(0.9), 0);
    d.write("ain1", hi, 0);
    const [p1, p2] = outs(d, "aout1", "aout2");
    expect(p1).toBeCloseTo(0.1, 9);
    expect(p2).toBe(0);
  });

  it("asleep (SLP low, or unwired: the board pulls it low) both channels are off", () => {
    const d = drv8833(ctx());
    set(d, { ain1: 1, ain2: 0, bin1: 0, bin2: 1 });
    expect(outs(d, "aout1", "aout2")).toEqual([0, 0]);
    expect(outs(d, "bout1", "bout2")).toEqual([0, 0]);
    set(d, { slp: 1 });
    expect(outs(d, "aout1", "aout2")).toEqual([1, 0]);
    set(d, { slp: 0 });
    expect(outs(d, "aout1", "aout2")).toEqual([0, 0]);
    expect(d.visual(0)).toMatchObject({ kind: "driver", channels: [0, 0] });
  });

  it("SLP wired straight to a supply wakes it; an input tied to a supply reads high", () => {
    const d = drv8833(ctx({ slp: 1, ain1: 1 }));
    expect(outs(d, "aout1", "aout2")).toEqual([1, 0]);
  });
});

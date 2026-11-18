import { describe, expect, it } from "vitest";
import { getPart } from "../../parts/catalog";
import type { Device, DeviceContext, Level } from "../types";
import { l298n, tb6612fng } from "./hBridge";

const ctx = (
  type: "l298n" | "tb6612fng",
  settings: Record<string, boolean> = {},
  fixed: Record<string, Level> = {},
): DeviceContext => ({
  partId: "h",
  part: { id: "h", type, name: "", x: 0, y: 0, settings },
  def: getPart(type)!,
  random: () => 0,
  fixedLevel: (pin) => fixed[pin] ?? null,
  neighbour: () => null,
});
const hi = { kind: "level" as const, level: 1 as const };
const lo = { kind: "level" as const, level: 0 as const };
const set = (d: Device, levels: Record<string, 0 | 1>) => {
  for (const [pin, l] of Object.entries(levels)) d.write(pin, l ? hi : lo, 0);
};
const outs = (d: Device, a: string, b: string) => [d.terminal!(a, 0), d.terminal!(b, 0)];

describe("L298N (L298 Table 5)", () => {
  it("with the EN jumpers fitted: forward, reverse, fast stop", () => {
    const d = l298n(ctx("l298n"));
    set(d, { in1: 1, in2: 0 });
    expect(outs(d, "out1", "out2")).toEqual([1, 0]);
    set(d, { in1: 0, in2: 1 });
    expect(outs(d, "out1", "out2")).toEqual([0, 1]);
    set(d, { in1: 1, in2: 1 });
    expect(outs(d, "out1", "out2")).toEqual([1, 1]);
    set(d, { in1: 0, in2: 0 });
    expect(outs(d, "out1", "out2")).toEqual([0, 0]);
    set(d, { in3: 0, in4: 1 });
    expect(outs(d, "out3", "out4")).toEqual([0, 1]);
    expect(d.visual(0)).toMatchObject({ kind: "driver", channels: [0, -1] });
    // Each OUT terminal too, for the diagram's live wires (R166).
    expect(d.visual(0)).toEqual({ kind: "driver", channels: [0, -1], outputs: { out1: 0, out2: 0, out3: 0, out4: 1 } });
  });

  it("with the jumpers off: EN low is free running, a pwm scales the speed", () => {
    const d = l298n(ctx("l298n", { enJumpers: false }));
    set(d, { in1: 1, in2: 0 });
    expect(outs(d, "out1", "out2")).toEqual([0, 0]); // EN never driven
    d.write("ena", hi, 0);
    expect(outs(d, "out1", "out2")).toEqual([1, 0]);
    d.write("ena", lo, 0);
    expect(outs(d, "out1", "out2")).toEqual([0, 0]);
    d.write("ena", { kind: "pwm", freqHz: 1000, duty: 0.5 }, 0);
    expect(outs(d, "out1", "out2")).toEqual([0.5, 0]);
    expect(d.visual(0)).toMatchObject({ kind: "driver", channels: [0.5, 0] });
  });

  it("an input wired straight to a supply reads high", () => {
    const d = l298n(ctx("l298n", {}, { in1: 1, in2: 0 }));
    expect(outs(d, "out1", "out2")).toEqual([1, 0]);
  });
});

describe("TB6612FNG (H-SW Control Function)", () => {
  const ready = () => {
    const d = tb6612fng(ctx("tb6612fng"));
    set(d, { stby: 1, pwma: 1, pwmb: 1 });
    return d;
  };
  it.each([
    [1, 1, 1, [0, 0]], // short brake
    [0, 1, 1, [0, 1]], // CCW
    [0, 1, 0, [0, 0]], // short brake
    [1, 0, 1, [1, 0]], // CW
    [1, 0, 0, [0, 0]], // short brake
    [0, 0, 1, [0, 0]], // stop
  ] as const)("IN1=%i IN2=%i PWM=%i", (in1, in2, pwm, want) => {
    const d = ready();
    set(d, { ain1: in1, ain2: in2, pwma: pwm });
    expect(outs(d, "ao1", "ao2")).toEqual(want);
  });

  it("STBY low (or undriven: it has a pull-down) is standby", () => {
    const d = tb6612fng(ctx("tb6612fng"));
    set(d, { ain1: 1, ain2: 0, pwma: 1 });
    expect(outs(d, "ao1", "ao2")).toEqual([0, 0]);
    d.write("stby", hi, 0);
    expect(outs(d, "ao1", "ao2")).toEqual([1, 0]);
    d.write("stby", lo, 0);
    expect(outs(d, "ao1", "ao2")).toEqual([0, 0]);
  });

  it("PWM scales channel B, and STBY wired to VCC counts as high", () => {
    const d = tb6612fng(ctx("tb6612fng", {}, { stby: 1 }));
    set(d, { bin1: 0, bin2: 1 });
    d.write("pwmb", { kind: "pwm", freqHz: 1000, duty: 0.25 }, 0);
    expect(outs(d, "bo1", "bo2")).toEqual([0, 0.25]);
    expect(d.visual(0)).toMatchObject({ kind: "driver", channels: [0, -0.25] });
  });
});

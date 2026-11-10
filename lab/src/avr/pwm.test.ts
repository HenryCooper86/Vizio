// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Drive } from "../../../src/sim/types";
import { MIN_PWM_HZ, PwmMeter } from "./pwm";

const HZ = 16_000_000;

/** Feed `n` periods of a square wave (high for `high` of every `period` cycles) from `t0`; the drives reported. */
function wave(
  m: PwmMeter,
  period: number,
  high: number,
  n: number,
  t0 = 0,
): { drives: Drive[]; end: number } {
  const drives: Drive[] = [];
  let t = t0;
  for (let i = 0; i < n; i++) {
    const a = m.edge(1, t);
    if (a) drives.push(a);
    const b = m.edge(0, t + high);
    if (b) drives.push(b);
    t += period;
  }
  return { drives, end: t };
}

describe("PwmMeter", () => {
  it("reports analogWrite's 490 Hz as one pwm after two periods", () => {
    const m = new PwmMeter(HZ, true);
    const period = 32_640; // Timer1/2 phase-correct at ÷64: 16 MHz / 64 / 510
    const { drives } = wave(m, period, period / 4, 20);
    expect(drives.slice(0, 4)).toEqual([
      { kind: "level", level: 1 },
      { kind: "level", level: 0 },
      { kind: "level", level: 1 },
      { kind: "level", level: 0 },
    ]);
    const pwms = drives.filter((d) => d.kind === "pwm");
    expect(pwms).toHaveLength(1);
    expect(pwms[0]).toMatchObject({ kind: "pwm", duty: 0.25 });
    expect((pwms[0] as { freqHz: number }).freqHz).toBeCloseTo(HZ / period, 6);
    expect(m.inPwm).toBe(true);
  });

  it("reads the Servo library's 50 Hz frames and follows a new pulse width", () => {
    const m = new PwmMeter(HZ, true);
    const frame = 20 * 16_000; // 20 ms
    const first = wave(m, frame, 1500 * 16, 4); // 1.5 ms
    expect(first.drives.at(-1)).toMatchObject({ kind: "pwm", duty: 0.075 });
    const next = wave(m, frame, 2000 * 16, 4, first.end); // 2 ms
    expect(next.drives).toHaveLength(1);
    expect(next.drives[0]).toMatchObject({ kind: "pwm", duty: 0.1 });
  });

  it("keeps a slow blink as levels", () => {
    const m = new PwmMeter(HZ, true);
    const period = Math.ceil(HZ / (MIN_PWM_HZ - 1));
    const { drives } = wave(m, period, period / 2, 10);
    expect(drives.every((d) => d.kind === "level")).toBe(true);
    expect(drives).toHaveLength(20);
  });

  it("gives an edge-counting pin (a sonar's Trig) levels however fast it toggles", () => {
    const m = new PwmMeter(HZ, false);
    const { drives } = wave(m, 16_000, 160, 10);
    expect(drives.every((d) => d.kind === "level")).toBe(true);
  });

  it("falls back to the level once the edges stop for more than two periods", () => {
    const m = new PwmMeter(HZ, true);
    const period = 16_384; // 976.5625 Hz
    const { end } = wave(m, period, 4_160, 6);
    m.edge(1, end); // analogWrite(pin, 255): the timer lets go with the pin high
    expect(m.idle(end + 2 * period)).toBeNull();
    expect(m.idle(end + 2 * period + 1)).toEqual({ kind: "level", level: 1 });
    expect(m.inPwm).toBe(false);
  });
});

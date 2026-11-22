// PWM from edges. The AVR toggles a pin (a timer's compare output, or the
// Servo library's interrupt flipping a pin by hand); the board's devices take
// a pwm as one `{ pwm, freqHz, duty }` drive, not as hundreds of level writes
// a second. A meter per output pin watches its edges on the CPU's cycle
// clock: once two whole periods agree it reports a pwm, and while edges keep
// coming it reports changes; a pin that stops toggling for more than two
// periods falls back to its level.
//
// Only fast toggling is a pwm: a 1 Hz blink is two levels a second, not a
// 1 Hz pwm at 50 %. The floor sits below the Servo library's 50 Hz frame and
// above the rate a sketch blinks or pings at.

import type { Drive, Level } from "../../../src/sim/types";

/** The slowest toggling read as a pwm (Servo's frames are 50 Hz, analogWrite's 490 or 980 Hz). */
export const MIN_PWM_HZ = 40;
/**
 * Device pins (`type:pin`) that count edges: an HC-SR04 ranges on each fall of
 * Trig, an A4988 or a DRV8825 steps on each rise of STEP. They always get levels, never a
 * measured pwm, however fast they toggle.
 */
export const EDGE_PINS: ReadonlySet<string> = new Set([
  "hc-sr04:trig",
  "a4988:step",
  "drv8825:step",
]);
/** Periods (and high times) agree when within this share of the period, or a few cycles. */
const SAME = 0.01;
const SAME_CYCLES = 4;
/** A new pwm is reported only when it moves by this much: noise in the last cycle doesn't flood the board. */
const FREQ_STEP = 0.005;
const DUTY_STEP = 0.002;

const close = (a: number, b: number, period: number) =>
  Math.abs(a - b) <= Math.max(SAME_CYCLES, period * SAME);

export class PwmMeter {
  private level: Level = 0;
  /** The last rising edges, oldest first, and the falling edge after each (or null). */
  private rises: number[] = [];
  private falls: (number | null)[] = [];
  private lastEdge = -Infinity;
  private pwm: { freqHz: number; duty: number; period: number } | null = null;

  constructor(
    private readonly hz: number,
    /** False for a pin whose device counts edges (an HC-SR04's Trig, an A4988's STEP): it always gets levels. */
    public allowed: boolean,
  ) {}

  /** Whether the pin is being reported as a pwm. */
  get inPwm(): boolean {
    return this.pwm !== null;
  }

  /** Forget the pin's history (it became an input, or the CPU restarted). */
  clear(level: Level = 0): void {
    this.level = level;
    this.rises = [];
    this.falls = [];
    this.lastEdge = -Infinity;
    this.pwm = null;
  }

  /** An edge at `cycle`: the drive to write now, or null when the board already has it. */
  edge(level: Level, cycle: number): Drive | null {
    if (level === this.level) return null;
    const gap = cycle - this.lastEdge;
    this.level = level;
    this.lastEdge = cycle;
    if (level === 1) {
      this.rises.push(cycle);
      this.falls.push(null);
      if (this.rises.length > 3) {
        this.rises.shift();
        this.falls.shift();
      }
    } else if (this.falls.length) this.falls[this.falls.length - 1] = cycle;

    if (this.pwm && gap > 2 * this.pwm.period) {
      // It had stopped and now moves again: levels until a pwm shows again.
      this.pwm = null;
      this.rises = level === 1 ? [cycle] : [];
      this.falls = level === 1 ? [null] : [];
      return { kind: "level", level };
    }
    const seen = this.measure();
    if (!seen) return this.pwm ? null : { kind: "level", level };
    if (this.pwm) {
      if (
        Math.abs(seen.freqHz - this.pwm.freqHz) <=
          this.pwm.freqHz * FREQ_STEP &&
        Math.abs(seen.duty - this.pwm.duty) <= DUTY_STEP
      )
        return null;
    }
    this.pwm = seen;
    return { kind: "pwm", freqHz: seen.freqHz, duty: seen.duty };
  }

  /** Called as time passes: a pwm whose edges have stopped for two periods falls back to its level. */
  idle(cycle: number): Drive | null {
    if (!this.pwm || cycle - this.lastEdge <= 2 * this.pwm.period) return null;
    this.pwm = null;
    this.rises = [];
    this.falls = [];
    return { kind: "level", level: this.level };
  }

  /** Two whole periods that agree, in period and high time, fast enough to be a pwm. */
  private measure(): { freqHz: number; duty: number; period: number } | null {
    if (!this.allowed || this.rises.length < 3) return null;
    const [r1, r2, r3] = this.rises;
    const [f1, f2] = this.falls;
    if (f1 === null || f2 === null) return null;
    const p1 = r2 - r1;
    const p2 = r3 - r2;
    const h1 = f1 - r1;
    const h2 = f2 - r2;
    if (!close(p1, p2, p2) || !close(h1, h2, p2)) return null;
    const freqHz = this.hz / p2;
    if (freqHz < MIN_PWM_HZ) return null;
    return { freqHz, duty: h2 / p2, period: p2 };
  }
}

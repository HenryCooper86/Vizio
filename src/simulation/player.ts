import { SAMPLE_STEP, TIME_EPSILON, clampPlayhead } from "./motion";
import type { MotionScenario } from "../model/prototyping";

/**
 * Bound on fixed steps evaluated in one playback catch-up burst. Excess
 * wall-clock backlog is dropped and reported as incomplete sampling.
 */
export const MAX_CATCHUP_STEPS = 240;
/** Maximum seek work per slice; subsequent slices continue without skipping. */
export const MAX_SEEK_STEPS = 600;

export type Catchup = { steps: number; capped: boolean };

/** Fixed-timestep accumulator shared by motion playback and physics runs. */
export class Stepper {
  private accumulator = 0;

  constructor(public readonly maxCatchupSteps: number = MAX_CATCHUP_STEPS) {}

  reset() {
    this.accumulator = 0;
  }

  /** Real elapsed seconds become whole fixed steps, bounded per burst. */
  advance(deltaSeconds: number): Catchup {
    this.accumulator += Math.max(0, deltaSeconds);
    let steps = Math.floor(this.accumulator / SAMPLE_STEP);
    this.accumulator -= steps * SAMPLE_STEP;
    if (steps > this.maxCatchupSteps) {
      this.accumulator = 0;
      return { steps: this.maxCatchupSteps, capped: true };
    }
    return { steps, capped: false };
  }
}

/** Motion playhead over one scenario. */
export class MotionPlayer {
  time: number;

  constructor(public scenario: MotionScenario) {
    this.time = clampPlayhead(0, scenario.duration);
  }

  /**
   * Advance exactly one fixed step. The last fixed-grid sample strictly below
   * the duration is always emitted; the fractional endpoint at the scenario
   * duration is a separate final sample, never merged into a grid sample.
   */
  stepForward(): { time: number; done: boolean } {
    const duration = this.scenario.duration;
    if (this.time >= duration) return { time: duration, done: true };
    const next =
      (Math.floor((this.time + TIME_EPSILON) / SAMPLE_STEP) + 1) * SAMPLE_STEP;
    if (next >= duration - TIME_EPSILON) {
      this.time = duration;
      return { time: duration, done: true };
    }
    this.time = next;
    return { time: next, done: false };
  }

  seek(time: number) {
    this.time = clampPlayhead(time, this.scenario.duration);
  }
}

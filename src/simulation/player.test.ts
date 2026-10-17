import { describe, expect, it } from "vitest";
import { MotionPlayer, Stepper } from "./player";
import { SAMPLE_STEP } from "./motion";
import type { MotionScenario } from "../model/prototyping";

describe("Stepper", () => {
  it("converts elapsed time into whole fixed steps", () => {
    const stepper = new Stepper();
    expect(stepper.advance(0.1)).toEqual({ steps: 6, capped: false });
    expect(stepper.advance(SAMPLE_STEP / 2)).toEqual({
      steps: 0,
      capped: false,
    });
    expect(stepper.advance(SAMPLE_STEP / 2)).toEqual({
      steps: 1,
      capped: false,
    });
  });

  it("bounds catch-up bursts and reports the cap honestly", () => {
    const stepper = new Stepper(3);
    const burst = stepper.advance(120);
    expect(burst.steps).toBe(3);
    expect(burst.capped).toBe(true);
    // The leftover is dropped: a capped burst never compounds hidden debt.
    expect(stepper.advance(0)).toEqual({ steps: 0, capped: false });
  });
});

describe("MotionPlayer", () => {
  const scenario: MotionScenario = {
    id: "s",
    name: "Sweep",
    duration: 1,
    keyframes: [],
  };

  it("advances on the fixed grid and finishes at the duration", () => {
    const player = new MotionPlayer(scenario);
    for (let i = 0; i < 59; i++) {
      const step = player.stepForward();
      expect(step.done).toBe(false);
      expect(step.time).toBeCloseTo((i + 1) * SAMPLE_STEP);
    }
    const last = player.stepForward();
    expect(last.time).toBe(1);
    expect(last.done).toBe(true);
  });

  it("keeps the last fixed-grid sample before a fractional endpoint", () => {
    // Duration 0.12 is not on the 1/60 s grid: the grid sample at 0.11666…
    // is a required collision sample and must not be replaced by 0.12.
    const offGrid: MotionScenario = { ...scenario, duration: 0.12 };
    const player = new MotionPlayer(offGrid);
    player.seek(0.1);
    const grid = player.stepForward();
    expect(grid.done).toBe(false);
    expect(grid.time).toBeCloseTo(0.1 + SAMPLE_STEP, 9);
    const endpoint = player.stepForward();
    expect(endpoint.done).toBe(true);
    expect(endpoint.time).toBe(0.12);
    // Stepping past the end is an idempotent done, not another sample.
    expect(player.stepForward()).toEqual({ time: 0.12, done: true });
  });

  it("returns to the global sampling grid after a fractional seek", () => {
    const player = new MotionPlayer(scenario);
    player.seek(0.12);
    expect(player.stepForward().time).toBeCloseTo(8 * SAMPLE_STEP, 10);
    expect(player.stepForward().time).toBeCloseTo(9 * SAMPLE_STEP, 10);
  });

  it("clamps seeks into the scenario duration", () => {
    const player = new MotionPlayer(scenario);
    player.seek(99);
    expect(player.time).toBe(1);
    player.seek(-5);
    expect(player.time).toBe(0);
  });
});

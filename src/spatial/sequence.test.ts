import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PresentationScene } from "../model/types";
import { createPresentationSequence } from "./sequence";
const scenes: PresentationScene[] = [1, 2].map((n) => ({
  id: String(n),
  name: String(n),
  caption: String(n),
  duration: 2,
  camera: { position: [10, 20, 30], target: [0, 0, 0] },
  explosion: { amount: 0, mode: "assembly" },
  grid: true,
  orbit: false,
}));
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());
function fixture() {
  const callbacks = {
    apply: vi.fn(),
    freeze: vi.fn(),
    resume: vi.fn(),
    state: vi.fn(),
    complete: vi.fn(),
  };
  return { ...callbacks, sequence: createPresentationSequence(callbacks) };
}
describe("presentation sequence timing", () => {
  it("resumes only the remaining transition and holds each scene for its remaining duration", () => {
    const { sequence, apply, resume, complete } = fixture();
    sequence.start(scenes);
    vi.advanceTimersByTime(2300);
    expect(apply).toHaveBeenLastCalledWith(scenes[1], 1, 700);
    sequence.pause();
    vi.advanceTimersByTime(5000);
    expect(complete).not.toHaveBeenCalled();
    sequence.resume();
    expect(resume).toHaveBeenLastCalledWith(scenes[1], 400);
    vi.advanceTimersByTime(1699);
    expect(complete).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(complete).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(10000);
    expect(apply).toHaveBeenCalledTimes(2);
  });
  it("stops scheduled work without completing and snapshots its inputs", () => {
    const { sequence, apply, complete } = fixture();
    const input = structuredClone(scenes);
    sequence.start(input);
    input[1].caption = "changed";
    vi.advanceTimersByTime(2000);
    expect(apply.mock.lastCall?.[0].caption).toBe("2");
    sequence.dispose();
    vi.advanceTimersByTime(10000);
    expect(complete).not.toHaveBeenCalled();
  });
});

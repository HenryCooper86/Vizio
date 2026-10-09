import type { PresentationScene } from "../model/types";

export type SequenceState = "idle" | "playing" | "paused";
/** Owns one timer; scene durations include their camera transitions. */
export function createPresentationSequence(callbacks: {
  apply: (
    scene: PresentationScene,
    index: number,
    transitionMs: number,
  ) => void;
  freeze: () => void;
  resume: (scene: PresentationScene, transitionMs: number) => void;
  state: (state: SequenceState) => void;
  complete: () => void;
}) {
  let scenes: PresentationScene[] = [];
  let index = 0;
  let state: SequenceState = "idle";
  let remaining = 0;
  let elapsed = 0;
  let started = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const transition = 700;
  function schedule() {
    started = performance.now();
    timer = setTimeout(() => {
      timer = undefined;
      if (state !== "playing") return;
      if (index + 1 < scenes.length) enter(index + 1);
      else {
        state = "idle";
        callbacks.freeze();
        callbacks.state(state);
        callbacks.complete();
      }
    }, remaining);
  }
  function enter(next: number) {
    index = next;
    elapsed = 0;
    remaining = scenes[index].duration * 1000;
    callbacks.apply(scenes[index], index, index === 0 ? 0 : transition);
    schedule();
  }
  return {
    start(next: PresentationScene[]) {
      clearTimeout(timer);
      if (!next.length) return;
      scenes = structuredClone(next);
      state = "playing";
      callbacks.state(state);
      enter(0);
    },
    pause() {
      if (state !== "playing") return;
      clearTimeout(timer);
      const delta = performance.now() - started;
      remaining = Math.max(0, remaining - delta);
      elapsed += delta;
      state = "paused";
      callbacks.freeze();
      callbacks.state(state);
    },
    resume() {
      if (state !== "paused") return;
      state = "playing";
      callbacks.resume(
        scenes[index],
        index === 0 ? 0 : Math.max(0, transition - elapsed),
      );
      callbacks.state(state);
      schedule();
    },
    stop() {
      clearTimeout(timer);
      timer = undefined;
      if (state === "idle") return;
      state = "idle";
      callbacks.freeze();
      callbacks.state(state);
    },
    dispose() {
      clearTimeout(timer);
      state = "idle";
    },
  };
}

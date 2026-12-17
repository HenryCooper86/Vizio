// The console's hands, for a view that works the parts by hand (the Picture
// view's live controls, R214): the console's own setScene, Restart and Run, so a
// press reaches whichever console mode runs (scripted, real MicroPython or
// Vizio Lab) the way the scene strip's knobs do. ConsolePanel hands it up
// through `onControls`; App hands it down. Types only, so App's bundle takes
// nothing of the console with it.

import type { SceneKnob, SceneValue } from "./types";

export type ConsoleControls = {
  /** A board is built and what runs its code answers (in real mode, the worker is up): a scene change lands now. */
  ready: boolean;
  /** The board part the console runs; a reset button on another board is not this one's. */
  boardId: string | null;
  /** The console's own setScene: one knob of one part. */
  setScene(partId: string, id: SceneKnob["id"], value: SceneValue): void;
  /** A board's reset: the console restarts, and the starter program plays again when it was playing or would on a fresh start. */
  reset(): void;
  /**
   * The console's own Run for the starter program, as its button: for a shared
   * design, which waits for one. Nothing while it plays, or where a fresh start
   * already played it.
   */
  play(): void;
  /** Why a part's device isn't simulated, in the console's words; null when it is, or the part isn't wired to the board. */
  why(partId: string): string | null;
};

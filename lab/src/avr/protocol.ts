// Messages between a lab session (the companion's main thread) and the AVR
// worker (./worker.ts), which owns the emulated Uno or Nano and the SimBoard
// its devices live on. Structured-clone data over `worker_threads`.

import type { Design } from "../../../src/design/types";
import type {
  Drive,
  SceneKnob,
  SceneValue,
  SimVisual,
} from "../../../src/sim/types";
import type { AvrVariant } from "./pins";

/** Session → worker. */
export type AvrIn =
  /** Build (or rebuild) the SimBoard from this design; the program keeps running on the new board. */
  | { type: "design"; design: Design; boardId: string }
  /** An Intel HEX program (the text of `<sketch>.ino.hex`): load it and restart the AVR. */
  | { type: "load"; hex: string }
  | { type: "start" }
  | { type: "stop" }
  | { type: "reset" }
  /** Bytes typed into Serial. */
  | { type: "serial"; bytes: Uint8Array }
  | { type: "scene"; partId: string; id: SceneKnob["id"]; value: SceneValue };

/** Worker → session. */
export type AvrOut =
  /** The board is built (after each `design`). */
  | { type: "board"; variant: AvrVariant }
  /** A program was loaded: its size in bytes of flash. */
  | { type: "loaded"; bytes: number }
  /** Bytes the sketch sent on Serial. */
  | { type: "serial"; bytes: Uint8Array }
  /** The speed against real time (1 = real time) and how fast the emulator could run, once a second while running. */
  | { type: "speed"; x: number; capacity: number }
  /** The pins whose drive changed since the last message, with the drive each has now. */
  | { type: "pins"; pins: [string, Drive][] }
  /**
   * Something the maker should see in the terminal, said once (a serial
   * device too fast for SoftwareSerial). Plain text, one line, no newline.
   */
  | { type: "note"; message: string }
  /** Every simulated device's visual, when any changed. */
  | { type: "visuals"; visuals: [string, SimVisual][] }
  | { type: "error"; during: AvrIn["type"] | "worker"; message: string };

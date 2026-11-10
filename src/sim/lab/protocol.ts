// The protocol between the Console panel and Vizio Lab, the companion that
// runs in a local container (lab/, spec docs/superpowers/specs/2026-11-10-vizio-lab-design.md).
// The one file both sides import: the browser's client (./client.ts) and the
// companion (lab/src). JSON text frames over one WebSocket per session.
// Everything the companion sends is data for the panel to show; the browser
// never runs any of it.

import type { Warning } from "../../checks/types";
import type { Design } from "../../design/types";
import type { Lang } from "../../i18n/lang";
import type { SceneKnob, SceneValue, SimVisual } from "../types";

/** The port the companion listens on, 127.0.0.1 only. `VIZIO_LAB_PORT` changes it on both sides. */
export const LAB_PORT = 7340;
/** Bumped when a message changes shape; each side refuses a peer on another version. */
export const LAB_PROTOCOL = 1;
/** The largest `design` message the companion accepts, in bytes of JSON. */
export const LAB_DESIGN_CAP = 1_000_000;

/** Browser → companion. */
export type LabIn =
  | { type: "hello"; protocol: number; app: string }
  /** Build (or rebuild) the board from this design and, the first time, start the shell at this size. */
  | { type: "design"; design: Design; warnings: Warning[]; boardId: string; lang: Lang; cols: number; rows: number }
  | { type: "term.in"; data: string }
  | { type: "term.resize"; cols: number; rows: number }
  | { type: "scene"; partId: string; id: SceneKnob["id"]; value: SceneValue }
  /** End the shell and the board and start both afresh, as a reboot would. */
  | { type: "restart" };

/** Companion → browser. */
export type LabOut =
  | { type: "hello"; protocol: number; version: string; arch: string }
  /** The board is built and the shell runs: who is logged in where, the UART device names made, the setup file written. */
  | { type: "ready"; user: string; host: string; uarts: string[]; setupFile: string | null }
  /** A later `design` was applied; the shell was kept. */
  | { type: "updated"; uarts: string[]; setupFile: string | null }
  | { type: "term.out"; data: string }
  /** The shell ended on its own (`exit`); the panel offers Restart. */
  | { type: "term.exit"; code: number }
  | { type: "visuals"; entries: [string, SimVisual][] }
  | { type: "error"; code: LabErrorCode; message: string };

export type LabErrorCode =
  | "protocol" // the peer speaks another protocol version, or sent something unknown
  | "too-large" // the design message is over LAB_DESIGN_CAP
  | "bad-design" // parseDesign refused it
  | "not-a-board" // boardId isn't a board of the design
  | "unsupported-board" // a board the lab doesn't run (an Arduino, the Pico 2)
  | "busy" // too many sessions
  | "internal";

/** The board types the lab runs: the Linux boards, whose language is gpiozero or Hobot.GPIO. */
export const LAB_BOARDS: readonly string[] = ["raspberry-pi-5", "rdk-x5", "rdk-x3", "rdk-x3-module", "rdk-s100"];
export const labRuns = (boardType: string): boolean => LAB_BOARDS.includes(boardType);

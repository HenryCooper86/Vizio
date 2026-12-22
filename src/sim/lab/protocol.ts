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

/**
 * A board family is one lab image: the Linux boards share a Debian container; the Uno, Nano and
 * Mega 2560 run on avr8js; the ESP32 boards on the native core; the Pico 2 and Pico W on
 * MicroPython's unix port (R177 brought the Mega, the Pi 4, the Pico W and the ESP32-C3 in).
 */
export type LabFamily = "linux" | "avr" | "esp32" | "pico";
/** Each family's companion listens on its own port, 127.0.0.1 only, so two labs can run at once. */
export const LAB_PORT_BY_FAMILY: Readonly<Record<LabFamily, number>> = Object.freeze({ linux: 7340, avr: 7341, esp32: 7342, pico: 7343 });
/** The Linux family's port, and the one `VIZIO_LAB_PORT` overrides. */
export const LAB_PORT = LAB_PORT_BY_FAMILY.linux;
/** The published image per family. */
export const LAB_IMAGE_BY_FAMILY: Readonly<Record<LabFamily, string>> = Object.freeze({
  linux: "ghcr.io/henrycooper86/vizio-lab",
  avr: "ghcr.io/henrycooper86/vizio-lab-avr",
  esp32: "ghcr.io/henrycooper86/vizio-lab-esp32",
  pico: "ghcr.io/henrycooper86/vizio-lab-pico",
});
/**
 * The lab images' version: package.json's, which `lab/publish.sh` tags the
 * images with (a test keeps the two in step). The panel's `docker run` line
 * names this tag, so a maker who copies it gets these images and never a
 * stale `latest` from Docker's cache; bump it with any change under `lab/`, and
 * with a new part or device model: the companion bundles the catalog, the design
 * schema and the simulator, so an older image refuses a design with a newer part
 * (ruling R208).
 */
export const LAB_VERSION = "1.0.10";
/** A family's image at this site's version. */
export const labImage = (family: LabFamily): string => `${LAB_IMAGE_BY_FAMILY[family]}:${LAB_VERSION}`;
/**
 * True when a running companion's version (its `hello`) is older than this
 * site's. A development build ("dev") or anything that isn't x.y.z is never
 * called old.
 */
export function labOutdated(running: string | null | undefined): boolean {
  const parse = (v: string) => (/^\d+\.\d+\.\d+$/.test(v) ? v.split(".").map(Number) : null);
  const have = running ? parse(running) : null;
  const want = parse(LAB_VERSION)!;
  if (!have) return false;
  for (let i = 0; i < 3; i++) if (have[i] !== want[i]) return have[i] < want[i];
  return false;
}
/** Bumped when a message changes shape; each side refuses a peer on another version. */
export const LAB_PROTOCOL = 2;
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
  /** `family` and `boards`: what this companion runs, so the panel can say which image a board needs. */
  | { type: "hello"; protocol: number; version: string; arch: string; family: LabFamily; boards: string[] }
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
  | "unsupported-board" // a board no lab image runs
  | "wrong-family" // this companion's image doesn't hold the design's board; `message` names the image that does
  | "busy" // too many sessions
  | "internal";

/** Which family runs each board type. */
export const LAB_FAMILY_OF: Readonly<Record<string, LabFamily>> = Object.freeze({
  "raspberry-pi-5": "linux",
  "raspberry-pi-4": "linux",
  "rdk-x5": "linux",
  "rdk-x3": "linux",
  "rdk-x3-module": "linux",
  "rdk-s100": "linux",
  "arduino-uno-r3": "avr",
  "arduino-nano": "avr",
  "arduino-mega-2560-r3": "avr",
  "esp32-devkitc": "esp32",
  "esp32-s3-devkitc-1": "esp32",
  "esp32-c3-devkitm-1": "esp32",
  "pi-pico-2": "pico",
  "pi-pico-w": "pico",
});
export const labFamilyOf = (boardType: string): LabFamily | null =>
  Object.hasOwn(LAB_FAMILY_OF, boardType) ? LAB_FAMILY_OF[boardType] : null;
/** The board types of one family, in catalog order. */
export const labBoardsOf = (family: LabFamily): string[] => Object.keys(LAB_FAMILY_OF).filter((b) => LAB_FAMILY_OF[b] === family);

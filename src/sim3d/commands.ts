// The console commands that move the arm, for the boards in the design: the
// text the shells already accept (R126), never new syntax. commands.test.ts
// runs each one through its shell and checks the servo moved.

import type { Design } from "../design/types";
import { boardLanguage } from "../export/pinSetupModel";

/** The Serial Monitor's command (ESP32 boards): `servo <id> <pos>`. */
export const SERIAL_MONITOR_MOVE = "servo 1 3000";
/** The Python REPLs' (Pico 2, Pi 5, RDK boards): `vizio.bus_servo(id).move(pos)`; real MicroPython needs the import, the scripted REPLs accept it. */
export const PYTHON_MOVE = ["import vizio", "vizio.bus_servo(1).move(3000)"];

export type MoveHelp =
  /** Lines to type into the console. */
  | { kind: "code"; lines: string[] }
  /** An Uno or Nano: its Serial Monitor can't run the bus (SoftwareSerial at 1 Mbit/s). */
  | { kind: "avr" };

/** One entry per kind of shell the design's boards have, in the design's order. */
export function moveHelp(design: Design): MoveHelp[] {
  const out: MoveHelp[] = [];
  const seen = new Set<string>();
  for (const p of design.parts) {
    const lang = boardLanguage(p.type);
    if (!lang) continue;
    const key = lang === "arduino" ? (p.type.startsWith("esp32") ? "esp32" : "avr") : "python";
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(key === "avr" ? { kind: "avr" } : { kind: "code", lines: key === "esp32" ? [SERIAL_MONITOR_MOVE] : PYTHON_MOVE });
  }
  return out;
}

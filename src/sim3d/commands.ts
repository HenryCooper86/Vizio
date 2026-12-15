// The console commands that move the arm, for the boards in the design: the
// text the shells already accept (R126), never new syntax. commands.test.ts
// runs each one through its shell and checks the servo moved.

import { JOINT_IDS, type JointId } from "../design/joint";
import type { Design } from "../design/types";
import { consoleDevices } from "../sim/arduinoSketch";
import { armIn, defaultRobotFor } from "./arm";
import { boardLanguage } from "../export/pinSetupModel";

/** The Serial Monitor's command (ESP32 boards): `servo <id> <pos>`. */
export const SERIAL_MONITOR_MOVE = "servo 1 3000";
/** The Python REPLs' (Pico 2, Pi 5, RDK boards): `vizio.bus_servo(id).move(pos)`; real MicroPython needs the import, the scripted REPLs accept it. */
export const PYTHON_MOVE = ["import vizio", "vizio.bus_servo(1).move(3000)"];
/**
 * Where the hint sends the next two joints (R193), so the first lines raise the arm and swing it round instead of
 * folding it: the SO-ARM100's shoulder lift 2600 is −41° and its elbow 1700 is 55° (the middle of each range is
 * 2048), an arm held up and forward. Only the joints the design has a servo for get a line.
 */
export const POSE_STEPS: Readonly<Record<number, number>> = { 2: 2600, 3: 1700 };

const poseIds = (design: Design): number[] => {
  const arm = armIn(design);
  // Only for the SO-ARM100, whose joints 2 and 3 these numbers are for; a humanoid or a dog opens on another robot.
  return arm.kind === "arm" && !arm.hobby && defaultRobotFor(design) === "so-arm100" ? Object.keys(POSE_STEPS).map(Number).filter((id) => arm.parts[id]) : [];
};

export type MoveHelp =
  /** Lines to type into the console. */
  | { kind: "code"; lines: string[] }
  /** An Uno or Nano: its Serial Monitor can't run the bus (SoftwareSerial at 1 Mbit/s). */
  | { kind: "avr" };

/** The angle the hobby-servo example line sends: off the 90° every simulated servo starts at. */
export const HOBBY_DEGREES = 150;

/**
 * For an arm of hobby servos (R161): the Serial Monitor's own line for the
 * lowest joint's servo, by the name that console gives it (`servo1 150`), one
 * per Arduino-language board that reaches it. The Python consoles move a
 * hobby servo with the maker's own code, so they get no line.
 */
function hobbyHelp(design: Design, parts: Partial<Record<JointId, string>>): MoveHelp[] {
  const out: MoveHelp[] = [];
  const seen = new Set<string>();
  for (const p of design.parts) {
    if (boardLanguage(p.type) !== "arduino") continue;
    const devices = consoleDevices(design, p.id) ?? [];
    for (const id of JOINT_IDS) {
      const d = devices.find((x) => x.partId === parts[id] && (x.kind === "servo" || x.kind === "driverServo"));
      if (!d) continue;
      const line = `${d.name} ${HOBBY_DEGREES}`;
      if (!seen.has(line)) out.push({ kind: "code", lines: [line] });
      seen.add(line);
      break;
    }
  }
  return out;
}

/** One entry per kind of shell the design's boards have, in the design's order. */
export function moveHelp(design: Design): MoveHelp[] {
  const arm = armIn(design);
  if (arm.kind === "arm" && arm.hobby) return hobbyHelp(design, arm.parts);
  const out: MoveHelp[] = [];
  const seen = new Set<string>();
  for (const p of design.parts) {
    const lang = boardLanguage(p.type);
    if (!lang) continue;
    const key = lang === "arduino" ? (p.type.startsWith("esp32") ? "esp32" : "avr") : "python";
    if (seen.has(key)) continue;
    seen.add(key);
    const ids = poseIds(design);
    out.push(
      key === "avr"
        ? { kind: "avr" }
        : {
            kind: "code",
            lines:
              key === "esp32"
                ? [SERIAL_MONITOR_MOVE, ...ids.map((id) => `servo ${id} ${POSE_STEPS[id]}`)]
                : [...PYTHON_MOVE, ...ids.map((id) => `vizio.bus_servo(${id}).move(${POSE_STEPS[id]})`)],
          },
    );
  }
  return out;
}

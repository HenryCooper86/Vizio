// The console's one door into the simulation: build the board model for a
// design and pick the shell its board speaks (the Serial Monitor for the
// Arduino boards, a Python REPL for the Pico 2 and the Pi 5; null for a board
// with no shell yet, such as the RDK boards).

import type { Design } from "../design/types";
import type { Lang } from "../i18n/lang";
import type { Warning } from "../checks/types";
import { serialMonitor } from "./arduinoShell";
import { boardsIn, simModel } from "./model";
import { pythonRepl } from "./pyRepl";
import type { Shell, SimBoard } from "./types";

export { boardsIn };

export function buildBoard(design: Design, warnings: Warning[], boardId: string): SimBoard | null {
  try {
    return simModel(design, warnings, boardId);
  } catch {
    return null; // not a board of this design
  }
}

export function createShell(board: SimBoard, design: Design, lang: Lang): Shell | null {
  return serialMonitor(board, design, lang) ?? pythonRepl(board, design, lang);
}

// The Python REPL shells: MicroPython on the Pico 2, gpiozero on the Pi 5, Hobot.GPIO on the RDK boards.
// A small evaluator (./py) runs one line at a time over a fixed API; the
// board's generated setup code is pre-run so its names exist. Nothing is
// evaluated as JavaScript.

import { pinSetup } from "../export/pinSetup";
import type { Design } from "../design/types";
import { PY_REPL } from "../i18n/pyRepl";
import type { Lang } from "../i18n/lang";
import { Interp, NONE, PyError, PyRefusal, fn, type Bindings } from "./py/eval";
import { GPIOZERO_UNDERSTOOD, gpiozeroBindings } from "./py/gpiozero";
import { HOBOT_UNDERSTOOD, hobotBindings } from "./py/hobot";
import { MICROPYTHON_UNDERSTOOD, micropythonBindings } from "./py/micropython";
import { VIZIO_NAMES, vizioModule } from "./py/vizio";
import type { Shell, SimBoard } from "./types";

const BANNER: Record<"micropython" | "gpiozero" | "hobot", string[]> = {
  micropython: [
    "MicroPython v1.24.0 on 2024-10-25; Raspberry Pi Pico2 with RP2350",
    'Type "help()" for more information.',
  ],
  hobot: ["Python 3.10.12 (main) [GCC 11.4.0] on linux", 'Type "help", "copyright", "credits" or "license" for more information.'],
  gpiozero: ["Python 3.11.2 (main) [GCC 12.2.0] on linux", 'Type "help", "copyright", "credits" or "license" for more information.'],
};

/** The Python REPL for a Pico 2, Pi 5 or RDK board, or null for any other board. */
export function pythonRepl(board: SimBoard, design: Design, lang: Lang): Shell | null {
  const language = board.language;
  if (language !== "micropython" && language !== "gpiozero" && language !== "hobot") return null;
  const m = PY_REPL[lang];
  const bindings: Bindings =
    language === "micropython" ? micropythonBindings(board) : language === "hobot" ? hobotBindings(board) : gpiozeroBindings(board);
  const understood = language === "micropython" ? MICROPYTHON_UNDERSTOOD : language === "hobot" ? HOBOT_UNDERSTOOD : GPIOZERO_UNDERSTOOD;

  const setup = pinSetup(design, board.board.id, lang);
  const setupCode = setup?.code ?? "";
  const codeFilename = setup?.filename ?? "";

  // The shown program: the setup code with the helpers (real Python) before its "your code here" line.
  let code = setupCode;
  if (bindings.helperSource && setupCode) {
    const lines = setupCode.replace(/\n+$/, "").split("\n");
    const last = lines.pop() ?? "";
    code = [...lines, bindings.helperSource.replace(/\n+$/, ""), "", last].join("\n") + "\n";
  }

  // `vizio.*`: the serial and scene shortcuts, in every dialect. Importable, and there without an import.
  const vizio = vizioModule(board, m, (line) => interp.print(line));
  const interp: Interp = new Interp({ ...bindings.modules, vizio });
  const helperNames = Object.keys(bindings.natives);
  const banner = [...BANNER[language], m.simulated];

  // Pre-run the setup code, then make the helper functions available.
  let failed = false;
  for (const line of setupCode.split("\n")) {
    try {
      interp.run(line);
    } catch (e) {
      if (!failed) banner.push(m.preRanFailed(line));
      failed = true;
    }
  }
  for (const [name, v] of Object.entries(bindings.natives)) interp.globals.set(name, v);
  interp.globals.set("vizio", vizio);
  if (setup && !failed) banner.push(m.preRan(codeFilename));

  interp.defineBuiltin(
    "help",
    fn("help", () => {
      interp.print(m.helpIntro);
      interp.print(m.helpUnderstands(understood));
      const names = interp.globalNames().filter((n) => !helperNames.includes(n) && n !== "vizio");
      interp.print(names.length ? m.helpNames(names) : m.helpNoNames);
      if (helperNames.length) interp.print(m.helpHelpers(helperNames.map((n) => `${n}()`)));
      interp.print(m.helpVizio(VIZIO_NAMES));
      return NONE;
    }),
  );

  const runOne = (line: string): string[] => {
    try {
      return [...interp.run(line)];
    } catch (e) {
      if (e instanceof PyRefusal) return [m.refusal(understood)];
      // What the line printed before it raised still shows, as in Python.
      const printed = [...interp.printed];
      if (e instanceof PyError) return [...printed, e.message ? `${e.pyType}: ${e.message}` : e.pyType];
      return [...printed, `RuntimeError: ${e instanceof Error ? e.message : String(e)}`];
    }
  };

  return {
    banner,
    prompt: ">>> ",
    code,
    codeFilename,
    run: (line) => line.split("\n").flatMap(runOne),
    tick: () => [],
  };
}

// The console's state: which board, its simulated model and shell, the
// output log, the input history, and the clock that runs while the panel is
// open. The model is rebuilt when the design, the warnings or the board
// change (the simulation starts over: the design it stood for is gone).
//
// A Pico 2 can also run the real MicroPython (./mpy): a worker with its own
// copy of the board model, chosen by the header's switch and remembered on
// this device. In that mode the worker's output, prompt and visuals drive
// the panel; the scripted shell stays built underneath as the fallback.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Warning } from "../checks/types";
import type { Design } from "../design/types";
import { pinSetup } from "../export/pinSetup";
import { CONSOLE } from "../i18n/console";
import type { Lang } from "../i18n/lang";
import { boardsIn, buildBoard, createShell } from "./console";
import { realMicroPython, realSupported, type Prompt, type RealShell } from "./mpy/client";
import { exampleProgram } from "./mpy/example";
import type { SceneKnob, SceneValue, Shell, SimBoard, SimVisual } from "./types";

export type ConsoleLine = { kind: "in" | "out" | "err" | "note"; text: string };
export type ConsoleMode = "real" | "scripted";

const TICK_MS = 100;
const LOG_CAP = 400;
/** A design edit restarts the real MicroPython only once edits pause (a drag changes the design every frame). */
const REAL_DEBOUNCE_MS = 250;
export const REAL_PREF_KEY = "vizio-maker-v1:console-real";

function readRealPref(): boolean {
  try {
    return localStorage.getItem(REAL_PREF_KEY) !== "0";
  } catch {
    return true;
  }
}
function writeRealPref(real: boolean) {
  try {
    localStorage.setItem(REAL_PREF_KEY, real ? "1" : "0");
  } catch {
    /* not remembered: private mode or storage blocked */
  }
}

export type ConsoleState = {
  boards: Design["parts"];
  boardId: string | null;
  setBoardId(id: string): void;
  board: SimBoard | null;
  shell: Shell | null;
  lines: ConsoleLine[];
  run(line: string): void;
  clear(): void;
  restart(): void;
  /** Recall: the history entry `steps` back from the end (1 = last), or "" past the start. */
  recall(steps: number): string | null;
  historyLength: number;
  setScene(partId: string, id: SceneKnob["id"], value: SceneValue): void;
  /** Bumps whenever a scene knob or the clock changed what devices show. */
  tickCount: number;
  /** The prompt the input shows. */
  prompt: string;

  // ---- the real MicroPython
  /** The board can run the real MicroPython (a Pico 2): the header shows the switch. */
  realCapable: boolean;
  mode: ConsoleMode;
  setMode(mode: ConsoleMode): void;
  /** Real mode, still loading. */
  loading: boolean;
  /** Real mode: a line or a program is running; the input waits. */
  busy: boolean;
  program: string;
  setProgram(text: string): void;
  runProgram(): void;
  stopProgram(): void;
};

export function useConsole(design: Design, warnings: Warning[], lang: Lang, open: boolean, preferredBoard: string | null, onVisuals: (v: ReadonlyMap<string, SimVisual> | null) => void): ConsoleState {
  const m = CONSOLE[lang];
  const boards = useMemo(() => boardsIn(design), [design]);
  const [chosen, setChosen] = useState<string | null>(null);
  const boardId = useMemo(() => {
    if (chosen && boards.some((b) => b.id === chosen)) return chosen;
    if (preferredBoard && boards.some((b) => b.id === preferredBoard)) return preferredBoard;
    return boards[0]?.id ?? null;
  }, [boards, chosen, preferredBoard]);
  const [generation, setGeneration] = useState(0);

  // Rebuilt when the design, the warnings, the board or the language change,
  // and on Restart (`generation`). Nothing is built while the panel is hidden:
  // a drag's preview frames would otherwise rebuild the whole simulation.
  const built = useMemo(() => {
    if (!open || !boardId) return null;
    const board = buildBoard(design, warnings, boardId);
    if (!board) return null;
    return { board, shell: createShell(board, design, lang) };
  }, [open, design, warnings, boardId, lang, generation]);
  const board = built?.board ?? null;
  const shell = built?.shell ?? null;

  // Which shell: the real MicroPython for a Pico 2 unless the maker chose the
  // scripted one, or the real one couldn't start in this browser.
  const realCapable = board?.language === "micropython" && shell !== null;
  const [preferReal, setPreferReal] = useState(readRealPref);
  const [realFailed, setRealFailed] = useState(() => !realSupported());
  const mode: ConsoleMode = realCapable && preferReal && !realFailed ? "real" : "scripted";

  const [lines, setLines] = useState<ConsoleLine[]>([]);
  const history = useRef<string[]>([]);
  const [historyLength, setHistoryLength] = useState(0);
  const [tickCount, setTickCount] = useState(0);
  const lastVisuals = useRef<string>("");

  const append = useCallback((more: ConsoleLine[]) => {
    if (!more.length) return;
    setLines((prev) => {
      const next = prev.concat(more);
      return next.length > LOG_CAP ? next.slice(next.length - LOG_CAP) : next;
    });
  }, []);

  const sendVisuals = useCallback(
    (v: ReadonlyMap<string, SimVisual> | null) => {
      const key = v ? JSON.stringify([...v.entries()]) : "";
      if (key === lastVisuals.current) return;
      lastVisuals.current = key;
      onVisuals(v);
    },
    [onVisuals],
  );

  // A new scripted shell (new board, design or restart) starts its log with
  // its banner; after the real one failed, with the note that says so.
  const fellBack = realCapable && preferReal && realFailed;
  useEffect(() => {
    if (mode === "real") return;
    const note: ConsoleLine[] = fellBack ? [{ kind: "note", text: m.realFailed }] : [];
    setLines([...note, ...(shell ? shell.banner.map((text) => ({ kind: "note" as const, text })) : [])]);
  }, [shell, mode, fellBack, m]);

  // ---- the real MicroPython's worker
  const [real, setReal] = useState<RealShell | null>(null);
  const [realReady, setRealReady] = useState(false);
  const [realPrompt, setRealPrompt] = useState<Prompt>(">>> ");
  const [busyCount, setBusyCount] = useState(0);
  const openRef = useRef(open);
  openRef.current = open;
  // The worker outlives renders: it reaches the latest callback through a ref.
  const sendVisualsRef = useRef(sendVisuals);
  sendVisualsRef.current = sendVisuals;

  useEffect(() => {
    if (mode !== "real" || !board || !boardId) return;
    setLines([{ kind: "note", text: m.loading }]);
    setRealReady(false);
    setRealPrompt(">>> ");
    setBusyCount(0);
    let shellNow: RealShell | null = null;
    let first = true;
    const timer = window.setTimeout(() => {
      shellNow = realMicroPython(design, warnings, boardId, lang, {
        onReady(banner, prompt) {
          if (first) setLines(banner.map((text) => ({ kind: "note" as const, text })));
          first = false;
          setRealPrompt(prompt);
          setRealReady(true);
        },
        onOut: (text) => append([{ kind: "out", text }]),
        onErr: (text) => append([{ kind: "err", text }]),
        onPrompt(p) {
          setRealPrompt(p);
          setBusyCount((n) => Math.max(0, n - 1));
        },
        onDone: () => setBusyCount((n) => Math.max(0, n - 1)),
        onVisuals(v) {
          if (openRef.current) sendVisualsRef.current(v);
          setTickCount((n) => n + 1);
        },
        onFailed: () => setRealFailed(true),
      });
      setReal(shellNow);
    }, REAL_DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timer);
      shellNow?.dispose();
      setReal(null);
      setRealReady(false);
    };
    // `design` and `warnings` are what `board` was built from: `board` stands for them.
  }, [mode, board, boardId, lang, append, m]);

  // The scripted clock runs only while the panel is open; the real worker keeps its own.
  const pushVisuals = useCallback(() => {
    if (!board || !open) {
      sendVisuals(null);
      return;
    }
    if (mode === "real") return;
    sendVisuals(board.visuals());
  }, [board, open, mode, sendVisuals]);

  useEffect(() => {
    if (!open || !board || mode === "real") {
      if (!open || !board) sendVisuals(null);
      return;
    }
    pushVisuals();
    const id = window.setInterval(() => {
      board.tick(TICK_MS);
      if (shell) append(shell.tick(TICK_MS).map((text) => ({ kind: "out" as const, text })));
      pushVisuals();
      setTickCount((n) => n + 1);
    }, TICK_MS);
    return () => window.clearInterval(id);
  }, [open, board, shell, mode, append, pushVisuals, sendVisuals]);

  const remember = (text: string) => {
    if (!text.trim()) return;
    history.current.push(text);
    if (history.current.length > 100) history.current.shift();
    setHistoryLength(history.current.length);
  };

  const busy = mode === "real" && busyCount > 0;
  const run = useCallback(
    (line: string) => {
      if (!shell) return;
      const text = line.replace(/\r?\n/g, " ");
      if (mode === "real") {
        if (!real || !realReady || busyCount > 0) return;
        remember(text);
        append([{ kind: "in", text: realPrompt + text }]);
        setBusyCount((n) => n + 1);
        real.feed(text);
        return;
      }
      remember(text);
      const out = shell.run(text);
      append([{ kind: "in", text: shell.prompt + text }, ...out.map((t) => ({ kind: "out" as const, text: t }))]);
      pushVisuals();
    },
    [shell, mode, real, realReady, realPrompt, busyCount, append, pushVisuals],
  );

  const clear = useCallback(() => setLines([]), []);
  const restart = useCallback(() => {
    history.current = [];
    setHistoryLength(0);
    setGeneration((g) => g + 1);
  }, []);
  const recall = useCallback((steps: number) => {
    const h = history.current;
    if (steps <= 0) return "";
    if (steps > h.length) return null;
    return h[h.length - steps];
  }, []);
  const setScene = useCallback(
    (partId: string, id: SceneKnob["id"], value: SceneValue) => {
      const dev = board?.devices.find((d) => d.part.id === partId)?.device;
      if (!dev) return;
      // The panel's own model keeps the knob's value; in real mode the worker's board gets it too.
      dev.setScene(id, value);
      if (mode === "real") real?.setScene(partId, id, value);
      else pushVisuals();
      setTickCount((n) => n + 1);
    },
    [board, mode, real, pushVisuals],
  );

  const setMode = useCallback((next: ConsoleMode) => {
    writeRealPref(next === "real");
    setPreferReal(next === "real");
    if (next === "real") setRealFailed(!realSupported());
  }, []);

  // ---- the Program editor: the setup code with an example, until the maker edits it
  const defaultProgram = useMemo(() => {
    if (!board || !boardId || !realCapable) return "";
    const setup = pinSetup(design, boardId, lang);
    return setup ? exampleProgram(board, setup.code, lang) : "";
  }, [board, boardId, realCapable, lang]);
  const [edited, setEdited] = useState<{ boardId: string | null; text: string } | null>(null);
  const program = edited && edited.boardId === boardId ? edited.text : defaultProgram;
  const setProgram = useCallback((text: string) => setEdited({ boardId, text }), [boardId]);

  const runProgram = useCallback(() => {
    if (mode !== "real" || !real || !realReady || busyCount > 0) return;
    setBusyCount((n) => n + 1);
    real.run(program);
  }, [mode, real, realReady, busyCount, program]);
  const stopProgram = useCallback(() => {
    if (mode !== "real" || !real) return;
    real.stop();
    setBusyCount(0);
    setRealReady(false);
    setRealPrompt(">>> ");
    append([{ kind: "note", text: m.stopped }]);
  }, [mode, real, append, m]);

  return {
    boards,
    boardId,
    setBoardId: setChosen,
    board,
    shell,
    lines,
    run,
    clear,
    restart,
    recall,
    historyLength,
    setScene,
    tickCount,
    prompt: mode === "real" ? realPrompt : (shell?.prompt ?? ""),
    realCapable,
    mode,
    setMode,
    loading: mode === "real" && !realReady,
    busy,
    program,
    setProgram,
    runProgram,
    stopProgram,
  };
}

// The console's state: which board, its simulated model and shell, the
// output log, the input history, and the clock that runs while the panel is
// open. The model is rebuilt when the design, the warnings or the board
// change (the simulation starts over: the design it stood for is gone).
//
// A Pico 2 can also run the real MicroPython (./mpy): a worker with its own
// copy of the board model, chosen by the header's switch and remembered on
// this device. In that mode the worker's output, prompt and visuals drive
// the panel; the scripted shell stays built underneath as the fallback.
//
// A board of a lab family (Linux boards, Uno and Nano, ESP32, Pico 2) can also run Vizio Lab: a
// companion container on this computer (./lab), on the family's own port. While the panel is open and the maker wants it, the
// hook looks for the companion; when one answers, its real shell (a terminal)
// replaces the scripted log and its visuals drive the diagram. Where none
// answers the scripted shell runs exactly as before and the hook looks again
// every few seconds.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Warning } from "../checks/types";
import type { Design } from "../design/types";
import { useSimInputs } from "./inputs";
import { pinSetup } from "../export/pinSetup";
import { CONSOLE } from "../i18n/console";
import type { Lang } from "../i18n/lang";
import { boardsIn, buildBoard, createShell } from "./console";
import { realMicroPython, realSupported, type Prompt, type RealShell } from "./mpy/client";
import { isCustomPartId } from "../parts/custom";
import { connectLab, labSupported, type LabHandle } from "./lab/client";
import { labFamilyOf, type LabErrorCode, type LabFamily } from "./lab/protocol";
import { exampleProgram } from "./mpy/example";
import type { SceneKnob, SceneValue, Shell, SimBoard, SimVisual } from "./types";
import { visualsKey } from "./types";
import { AUTOPLAY } from "../i18n/autoplay";
import { starterProgram } from "../program/starterProgram";
import { autoplay, playSteps, type PlayStep } from "./autoplay";

export type ConsoleLine = { kind: "in" | "out" | "err" | "note"; text: string };
export type ConsoleMode = "real" | "scripted" | "lab";

const TICK_MS = 100;
const LOG_CAP = 400;
/** A design edit restarts the real MicroPython only once edits pause (a drag changes the design every frame). */
const REAL_DEBOUNCE_MS = 250;
export const REAL_PREF_KEY = "vizio-maker-v1:console-real";
export const LAB_PREF_KEY = "vizio-maker-v1:console-lab";
/** Whether the starter program runs by itself when the console starts (R192): on unless the maker stopped it. */
export const AUTOPLAY_PREF_KEY = "vizio-maker-v1:console-autoplay";
/** At most this many steps run at once (lines with no wait between them). */
const AUTOPLAY_BATCH = 64;
/** How long to wait before looking for the companion again. */
export const LAB_RETRY_MS = 5000;
/** The terminal's size until it reports its own. */
const LAB_COLS = 80;
const LAB_ROWS = 24;
/** Terminal output kept for a terminal that hasn't loaded yet. */
const TERM_BUFFER_CAP = 200_000;

function readLabPref(): boolean {
  try {
    return localStorage.getItem(LAB_PREF_KEY) !== "0";
  } catch {
    return true;
  }
}
function writeLabPref(on: boolean) {
  try {
    localStorage.setItem(LAB_PREF_KEY, on ? "1" : "0");
  } catch {
    /* not remembered: private mode or storage blocked */
  }
}

function readAutoplayPref(): boolean {
  try {
    return localStorage.getItem(AUTOPLAY_PREF_KEY) !== "0";
  } catch {
    return true;
  }
}
function writeAutoplayPref(on: boolean) {
  try {
    localStorage.setItem(AUTOPLAY_PREF_KEY, on ? "1" : "0");
  } catch {
    /* not remembered: private mode or storage blocked */
  }
}

/** The starter program player's state, for the panel's control. */
export type AutoplayState = {
  /** There is a starter program to run here, and nothing keeps it off (a challenge, Vizio Lab). */
  available: boolean;
  playing: boolean;
  start(): void;
  stop(): void;
};

export type LabState = {
  /** The Lab is the maker's choice for this board (the Lab / Scripted switch). */
  enabled: boolean;
  /** The board's lab family: which image and port this board needs; null for a board no lab runs. */
  family: LabFamily | null;
  /** What the connected companion says it runs (its hello); null until connected. */
  companion: { family: LabFamily | null; boards: string[] } | null;
  // "own-parts": the Lab is chosen, but the design has a part the maker made,
  // which the companion's older design check refuses; nothing is sent (R151).
  status: "off" | "looking" | "connected" | "unavailable" | "error" | "own-parts";
  version: string | null;
  user: string | null;
  host: string | null;
  /** The companion's or the client's message when status is "error". */
  error: { code: LabErrorCode; message: string } | null;
  /** The shell ended on its own: the panel offers Restart. */
  exited: boolean;
  /** Bumps each time a design update was applied to the board. */
  updates: number;
  /** The companion's output, for the terminal: output that arrived before a subscriber is replayed to the first one. */
  term: { subscribe(write: (data: string) => void): () => void };
  sendTerm(data: string): void;
  resize(cols: number, rows: number): void;
};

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
  /** Restart, and play the starter program again when it was playing or would on a fresh start (a board's reset, R214). */
  restartAndPlay(): void;
  /** Recall: the history entry `steps` back from the end (1 = last), or "" past the start. */
  recall(steps: number): string | null;
  historyLength: number;
  setScene(partId: string, id: SceneKnob["id"], value: SceneValue): void;
  /** Bumps whenever a scene knob or the clock changed what devices show. */
  tickCount: number;
  /** The visuals last sent (the board's own pin states among them), from whichever mode runs; null while nothing runs. */
  visuals: ReadonlyMap<string, SimVisual> | null;
  /** The prompt the input shows. */
  prompt: string;

  // ---- the real MicroPython
  /** The board can run the real MicroPython (a Pico 2): the header shows the switch. */
  realCapable: boolean;
  mode: ConsoleMode;
  setMode(mode: ConsoleMode): void;
  /** Real mode, still loading. */
  loading: boolean;
  /** Whether a scene knob set now reaches what runs the code: the board, and in real mode its worker (R214). */
  ready: boolean;
  /** Real mode: a line or a program is running; the input waits. */
  busy: boolean;
  program: string;
  setProgram(text: string): void;
  runProgram(): void;
  stopProgram(): void;

  // ---- Vizio Lab
  /** The board is one the Lab runs and this browser can open a socket. */
  labCapable: boolean;
  setLabEnabled(on: boolean): void;
  lab: LabState;

  // ---- the starter program, played by itself (R192)
  autoplay: AutoplayState;
};

export type ConsoleOptions = {
  /** A challenge hides the warnings: the starter program never runs (its notes would name what is wrong). */
  hidden?: boolean;
  /** A shared, read-only design: the starter program runs only when the viewer starts it. */
  readOnly?: boolean;
};

export function useConsole(
  latestDesign: Design,
  latestWarnings: Warning[],
  lang: Lang,
  open: boolean,
  preferredBoard: string | null,
  onVisuals: (v: ReadonlyMap<string, SimVisual> | null) => void,
  { hidden = false, readOnly = false }: ConsoleOptions = {},
): ConsoleState {
  const m = CONSOLE[lang];
  const ap = AUTOPLAY[lang];
  // Everything below sees the design the board was built from: an edit that leaves the circuit alone changes nothing here.
  const { design, warnings } = useSimInputs(latestDesign, latestWarnings, open);
  const boards = useMemo(() => boardsIn(design), [design]);
  const [chosen, setChosen] = useState<string | null>(null);
  // The last board the maker selected: selecting a sensor, or nothing, is not a wish for the first board again.
  const lastBoard = useRef<string | null>(null);
  if (preferredBoard && boards.some((b) => b.id === preferredBoard)) lastBoard.current = preferredBoard;
  const picked = lastBoard.current;
  const boardId = useMemo(() => {
    if (chosen && boards.some((b) => b.id === chosen)) return chosen;
    if (picked && boards.some((b) => b.id === picked)) return picked;
    return boards[0]?.id ?? null;
  }, [boards, chosen, picked]);
  const [generation, setGeneration] = useState(0);
  const boardType = boards.find((b) => b.id === boardId)?.type ?? "";
  const labFamily = labFamilyOf(boardType);
  const labCapable = labFamily !== null && labSupported();
  // A design with the maker's own parts never goes to the Lab: its companion
  // checks designs with an older build that doesn't know them. Adding one
  // while connected ends the session; the scripted console carries on.
  const ownParts = useMemo(() => design.parts.some((p) => isCustomPartId(p.type)), [design]);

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
  const [labEnabled, setLabEnabledState] = useState(readLabPref);
  const [labStatus, setLabStatus] = useState<LabState["status"]>("looking");
  const [labInfo, setLabInfo] = useState<{ version: string | null; user: string | null; host: string | null; companion: LabState["companion"] }>({ version: null, user: null, host: null, companion: null });
  const [labError, setLabError] = useState<LabState["error"]>(null);
  const [labExited, setLabExited] = useState(false);
  const [labUpdates, setLabUpdates] = useState(0);
  const [labAttempt, setLabAttempt] = useState(0);
  const [labHeld, setLabHeld] = useState(false);
  const mode: ConsoleMode = labCapable && labEnabled && !ownParts && labStatus === "connected" ? "lab" : realCapable && preferReal && !realFailed ? "real" : "scripted";

  const [lines, setLines] = useState<ConsoleLine[]>([]);
  const history = useRef<string[]>([]);
  const [historyLength, setHistoryLength] = useState(0);
  const [tickCount, setTickCount] = useState(0);
  const lastVisuals = useRef<string>("");
  // The latest visuals sent, from whichever mode runs: the pin readout reads the board's own entry (R165).
  const latestVisuals = useRef<ReadonlyMap<string, SimVisual> | null>(null);

  const append = useCallback((more: ConsoleLine[]) => {
    if (!more.length) return;
    setLines((prev) => {
      const next = prev.concat(more);
      return next.length > LOG_CAP ? next.slice(next.length - LOG_CAP) : next;
    });
  }, []);

  const sendVisuals = useCallback(
    (v: ReadonlyMap<string, SimVisual> | null) => {
      const key = v ? visualsKey(v.entries()) : "";
      if (key === lastVisuals.current) return;
      lastVisuals.current = key;
      latestVisuals.current = v;
      onVisuals(v);
    },
    [onVisuals],
  );

  // A new scripted shell (new board, design or restart) starts its log with
  // its banner; after the real one failed, with the note that says so.
  const fellBack = realCapable && preferReal && realFailed;
  useEffect(() => {
    if (mode !== "scripted") return;
    const note: ConsoleLine[] = fellBack ? [{ kind: "note", text: m.realFailed }] : [];
    setLines([...note, ...(shell ? shell.banner.map((text) => ({ kind: "note" as const, text })) : [])]);
  }, [shell, mode, fellBack, m]);

  // ---- the real MicroPython's worker
  const [real, setReal] = useState<RealShell | null>(null);
  // The board the worker was made for: a render in which the board has just been rebuilt still holds the last worker.
  const realFor = useRef<SimBoard | null>(null);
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
          // The worker builds its own board: knobs moved on the panel's since it was built (a press made
          // while the worker loaded, R214) are set on the worker's too.
          for (const k of labScene.current.values()) shellNow?.setScene(k.partId, k.id, k.value);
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
      realFor.current = board;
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
    if (mode !== "scripted") return;
    sendVisuals(board.visuals());
  }, [board, open, mode, sendVisuals]);

  useEffect(() => {
    if (!open || !board || mode !== "scripted") {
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

  // ---- Vizio Lab
  const designRef = useRef({ design, warnings, lang, boardId });
  designRef.current = { design, warnings, lang, boardId };
  const labHandle = useRef<LabHandle | null>(null);
  const labConnected = useRef(false);
  const labRetrying = useRef(false);
  const labSize = useRef({ cols: LAB_COLS, rows: LAB_ROWS });
  // What the companion was last sent, so a connect and its first edit effect don't both send.
  const labSent = useRef<{ design: Design; warnings: Warning[]; lang: Lang } | null>(null);
  // Knobs moved since the board was built, replayed into a fresh session.
  const labScene = useRef(new Map<string, { partId: string; id: SceneKnob["id"]; value: SceneValue }>());
  const termWriters = useRef(new Set<(data: string) => void>());
  const termBuffer = useRef<string[]>([]);
  const term = useMemo<LabState["term"]>(
    () => ({
      // The buffer is a rolling copy of the session's recent output, kept while
      // a terminal is attached too: a terminal mounted later (the lazy chunk
      // arriving, or React remounting it) replays what the shell has printed.
      subscribe(write) {
        termWriters.current.add(write);
        for (const chunk of termBuffer.current) write(chunk);
        return () => void termWriters.current.delete(write);
      },
    }),
    [],
  );
  const labWanted = labCapable && labEnabled && !ownParts && boardId !== null && (open || labHeld);

  useEffect(() => {
    if (!labWanted || !boardId) {
      setLabStatus("off");
      return;
    }
    // Only the first look says "looking"; a retry keeps the status block as it was, so it doesn't flicker.
    const retrying = labRetrying.current;
    if (!retrying) setLabStatus("looking");
    labRetrying.current = false;
    setLabExited(false);
    setLabInfo((i) => (i.version || i.user || i.host || i.companion ? { version: null, user: null, host: null, companion: null } : i));
    if (!retrying) setLabError(null);
    termBuffer.current = [];
    labSent.current = null;
    let retry: number | undefined;
    const later = () => {
      retry = window.setTimeout(() => {
        labRetrying.current = true;
        setLabAttempt((n) => n + 1);
      }, LAB_RETRY_MS);
    };
    const handle = connectLab({
      onConnected(version, companion) {
        // A late hello (after the deadline) cancels the retry; the board is pinned for the session so
        // clicking another part in the diagram doesn't switch boards and end the shell.
        window.clearTimeout(retry);
        labConnected.current = true;
        setLabHeld(true);
        setChosen(boardId);
        setLabError(null);
        setLabInfo((i) => ({ ...i, version, companion }));
        setLabStatus("connected");
        const now = designRef.current;
        labSent.current = { design: now.design, warnings: now.warnings, lang: now.lang };
        handle.sendDesign(now.design, now.warnings, boardId, now.lang, labSize.current.cols, labSize.current.rows);
        for (const s of labScene.current.values()) handle.send({ type: "scene", ...s });
      },
      onReady(info) {
        setLabInfo((i) => ({ ...i, user: info.user, host: info.host }));
        setLabExited(false);
        setLabError(null);
      },
      onUpdated() {
        setLabError(null);
        setLabUpdates((n) => n + 1);
      },
      onTerm(data) {
        for (const w of termWriters.current) w(data);
        termBuffer.current.push(data);
        let size = 0;
        for (let i = termBuffer.current.length - 1; i >= 0; i--) {
          size += termBuffer.current[i].length;
          if (size > TERM_BUFFER_CAP) {
            termBuffer.current = termBuffer.current.slice(i + 1);
            break;
          }
        }
      },
      onExit: () => setLabExited(true),
      onVisuals(v) {
        if (openRef.current) sendVisualsRef.current(v);
        setTickCount((n) => n + 1);
      },
      onUnavailable() {
        setLabStatus("unavailable");
        later();
      },
      onError(code, message) {
        setLabError({ code, message });
        // Refused before hello: busy may clear, so it is retried; another protocol won't change.
        if (!labConnected.current) {
          setLabStatus("error");
          if (code === "busy") later();
        }
      },
      onClose() {
        labConnected.current = false;
        setLabHeld(false);
        setLabStatus("unavailable");
        later();
      },
    }, labFamily ?? "linux");
    labHandle.current = handle;
    return () => {
      window.clearTimeout(retry);
      handle.close();
      if (labHandle.current === handle) labHandle.current = null;
      labConnected.current = false;
      setLabHeld(false);
    };
  }, [labWanted, boardId, labFamily, labAttempt]);

  // A design edit reaches the companion once edits pause; it keeps the shell.
  useEffect(() => {
    if (!labConnected.current || !open || !boardId || labStatus !== "connected" || ownParts) return;
    const sent = labSent.current;
    if (sent && sent.design === design && sent.warnings === warnings && sent.lang === lang) return;
    const timer = window.setTimeout(() => {
      labSent.current = { design, warnings, lang };
      labHandle.current?.sendDesign(design, warnings, boardId, lang, labSize.current.cols, labSize.current.rows);
    }, REAL_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [design, warnings, lang, boardId, open, labStatus, ownParts]);

  // The panel's board is rebuilt on a design change and its knobs start over; so does the companion's.
  // A board rebuilt for the same design (the panel reopened) keeps its knobs: the companion still has them.
  useEffect(() => {
    if (!board) return;
    if (labSent.current?.design === design) {
      for (const s of labScene.current.values()) board.devices.find((d) => d.part.id === s.partId)?.device?.setScene(s.id, s.value);
    } else labScene.current.clear();
  }, [board]);

  const sendTerm = useCallback((data: string) => labHandle.current?.send({ type: "term.in", data }), []);
  const resize = useCallback((cols: number, rows: number) => {
    labSize.current = { cols, rows };
    labHandle.current?.send({ type: "term.resize", cols, rows });
  }, []);
  const setLabEnabled = useCallback((on: boolean) => {
    writeLabPref(on);
    setLabEnabledState(on);
  }, []);

  // ---- the starter program, played by itself (R192)
  // When the console starts on a design (the panel opens, another design or
  // board), the starter program runs unless the maker stopped it last time: in
  // the scripted shells as the player's lines (./autoplay.ts), each typed into
  // the shell; on the real MicroPython as the program itself. A line of the
  // maker's own, Stop, Restart or an edit that builds the board again stops
  // it; only a fresh start or the Run button starts it again. A challenge
  // keeps it off, and a shared design waits for the viewer to press Run.
  const [autoPref, setAutoPref] = useState(readAutoplayPref);
  const autoPrefRef = useRef(autoPref);
  autoPrefRef.current = autoPref;
  const [playing, setPlaying] = useState(false);
  type Player = { shell: Shell; steps: Generator<PlayStep>; timer: number | undefined; rest: string[] };
  const playerRef = useRef<Player | null>(null);
  const shellRef = useRef(shell);
  shellRef.current = shell;
  const pushVisualsRef = useRef(pushVisuals);
  pushVisualsRef.current = pushVisuals;
  // `design` is what `shell` was built from: `shell` stands for it.
  const timeline = useMemo(() => (shell && boardId && mode === "scripted" && !hidden ? autoplay(design, boardId, shell.code, lang) : null), [shell, boardId, mode, hidden, lang]);
  const realStarter = useMemo(() => (board && boardId && mode === "real" && !hidden ? starterProgram(design, boardId, lang) : null), [board, boardId, mode, hidden, lang]);

  /** The player's lines into the shell, echoed as typed; nothing goes into the input's history. */
  const feed = (sh: Shell, text: string[]): ConsoleLine[] =>
    text.flatMap((l) => [{ kind: "in" as const, text: sh.prompt + l }, ...sh.run(l).map((t) => ({ kind: "out" as const, text: t }))]);

  const stopPlayer = useCallback(
    (why: "button" | "typed" | "rebuilt" | "hidden" | "gone") => {
      const p = playerRef.current;
      if (!p) return;
      window.clearTimeout(p.timer);
      playerRef.current = null;
      setPlaying(false);
      if (why === "gone") return;
      // What is still moving is put back at rest, typed like the rest (not on a board that is gone).
      const out = why !== "rebuilt" && p.shell === shellRef.current ? feed(p.shell, p.rest) : [];
      out.push({ kind: "note", text: why === "typed" ? ap.tookOver : why === "rebuilt" ? ap.rebuilt : ap.stopped });
      append(out);
      if (why !== "rebuilt") pushVisualsRef.current();
    },
    [append, ap],
  );
  const stopPlayerRef = useRef(stopPlayer);
  stopPlayerRef.current = stopPlayer;

  const startPlayer = useCallback(
    (sh: Shell, tl: NonNullable<typeof timeline>) => {
      window.clearTimeout(playerRef.current?.timer);
      const p: Player = { shell: sh, steps: playSteps(tl), timer: undefined, rest: [] };
      playerRef.current = p;
      setPlaying(true);
      const next = () => {
        if (playerRef.current !== p) return;
        const out: ConsoleLine[] = [];
        let wait = 0;
        // Steps with no wait between them run together, as fast typing would.
        for (let i = 0; i < AUTOPLAY_BATCH; i++) {
          const r = p.steps.next();
          if (r.done) {
            playerRef.current = null;
            setPlaying(false);
            break;
          }
          const s = r.value;
          if ("note" in s) out.push({ kind: "note", text: s.note });
          else {
            out.push(...feed(sh, [s.line]));
            p.rest = s.rest ?? [];
          }
          wait = s.waitMs;
          if (wait > 0) break;
        }
        append(out);
        pushVisualsRef.current();
        if (playerRef.current === p) p.timer = window.setTimeout(next, wait);
      };
      p.timer = window.setTimeout(next, 0);
    },
    [append],
  );

  // Restart with the starter program (a board's reset button in the Picture view, R214): the next board
  // built plays it again, as a fresh start would, though the design and board are the same.
  const replayNext = useRef(false);
  // A fresh start runs it: the first board built for a design and board since the panel opened.
  const startedFor = useRef<string | null>(null);
  useEffect(() => {
    const key = shell && boardId && mode === "scripted" ? `${design.id}:${boardId}` : null;
    const fresh = key !== null && startedFor.current !== key;
    const replay = mode === "scripted" && key !== null && replayNext.current;
    const p = playerRef.current;
    // Another design or board says nothing of the last one's player; the same one built again does.
    if (p && (p.shell !== shell || mode !== "scripted")) stopPlayerRef.current(fresh || replay || key === null ? "gone" : "rebuilt");
    if (mode !== "scripted") return;
    startedFor.current = key;
    if (!shell || !boardId) return;
    if (replay) replayNext.current = false;
    if (((fresh && autoPrefRef.current && !readOnly) || replay) && timeline) startPlayer(shell, timeline);
    // `design.id` and `readOnly` are read at the moment the shell arrives.
  }, [shell, timeline, mode, boardId, startPlayer]);
  useEffect(() => {
    if (hidden && playerRef.current) stopPlayerRef.current("hidden");
  }, [hidden]);
  useEffect(
    () => () => {
      // Unmounted (or React's development check of it): the next mount is a fresh start.
      window.clearTimeout(playerRef.current?.timer);
      playerRef.current = null;
      startedFor.current = null;
      realStartedFor.current = null;
    },
    [],
  );

  // The real MicroPython runs the starter program itself, once its worker is ready on a fresh start.
  const realStartedFor = useRef<string | null>(null);
  const realPlaying = useRef(false);
  const runRealStarter = useCallback(() => {
    if (!real || !realStarter) return;
    append([{ kind: "note", text: ap.introReal(realStarter.filename) }]);
    realPlaying.current = true;
    setPlaying(true);
    setBusyCount((n) => n + 1);
    real.run(realStarter.code);
  }, [real, realStarter, append, ap]);
  useEffect(() => {
    if (mode !== "real" || !board || !boardId) {
      realStartedFor.current = null;
      return;
    }
    if (!realReady || !real || realFor.current !== board) return;
    const key = `${design.id}:${boardId}`;
    const fresh = realStartedFor.current !== key;
    realStartedFor.current = key;
    const replay = replayNext.current;
    replayNext.current = false;
    if (((fresh && autoPrefRef.current && !readOnly) || replay) && realStarter && busyCount === 0) runRealStarter();
  }, [mode, board, boardId, realReady, real, realStarter, runRealStarter]);
  useEffect(() => {
    if (busyCount === 0 && realPlaying.current) {
      realPlaying.current = false;
      setPlaying(false);
    }
  }, [busyCount]);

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
      // A line of the maker's own: they take over from the starter program.
      if (playerRef.current) stopPlayerRef.current("typed");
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
    if (mode === "lab") {
      // A reboot: the companion's board starts over, so the panel's model and knobs do too.
      setLabExited(false);
      labScene.current.clear();
      setGeneration((g) => g + 1);
      labHandle.current?.send({ type: "restart" });
      return;
    }
    history.current = [];
    setHistoryLength(0);
    setGeneration((g) => g + 1);
  }, [mode]);
  /**
   * Restart, and play the starter program again on the board that comes up
   * when it was playing or a fresh start would play it: what a board's reset
   * button does to the program on it (R214). Vizio Lab's companion reboots.
   */
  const playingRef = useRef(false);
  playingRef.current = playing;
  const restartAndPlay = useCallback(() => {
    if (mode !== "lab") replayNext.current = !hidden && (playingRef.current || autoPrefRef.current);
    restart();
  }, [mode, hidden, restart]);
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
      labScene.current.set(`${partId}:${id}`, { partId, id, value });
      if (mode === "lab") labHandle.current?.send({ type: "scene", partId, id, value });
      else if (mode === "real") real?.setScene(partId, id, value);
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

  // A challenge that starts while the real MicroPython runs the starter program stops it too.
  useEffect(() => {
    if (hidden && realPlaying.current) stopProgram();
  }, [hidden, stopProgram]);

  const autoplayState: AutoplayState = {
    available: !hidden && (mode === "scripted" ? timeline !== null : mode === "real" ? realStarter !== null : false),
    playing: mode === "real" ? playing && busy : playing,
    start() {
      // The choice is remembered for the maker's own designs; a shared one's viewer only runs it this time.
      if (!readOnly) writeAutoplayPref(true);
      setAutoPref(true);
      if (mode === "scripted" && shell && timeline) startPlayer(shell, timeline);
      else if (mode === "real" && realReady && !busy) runRealStarter();
    },
    stop() {
      if (!readOnly) writeAutoplayPref(false);
      setAutoPref(false);
      if (mode === "real") {
        if (realPlaying.current) stopProgram();
      } else stopPlayer("button");
    },
  };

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
    restartAndPlay,
    recall,
    historyLength,
    setScene,
    tickCount,
    visuals: latestVisuals.current,
    prompt: mode === "real" ? realPrompt : (shell?.prompt ?? ""),
    realCapable,
    mode,
    setMode,
    loading: mode === "real" && !realReady,
    // What the console's knobs reach now: the board, and in real mode the worker once it is up.
    ready: mode === "real" ? realReady && real !== null && realFor.current === board : board !== null,
    busy,
    program,
    setProgram,
    runProgram,
    stopProgram,
    labCapable,
    setLabEnabled,
    autoplay: autoplayState,
    lab: {
      enabled: labEnabled,
      family: labFamily,
      status: labWanted ? labStatus : labCapable && labEnabled && ownParts && boardId !== null ? "own-parts" : "off",
      ...labInfo,
      error: labError,
      exited: labExited,
      updates: labUpdates,
      term,
      sendTerm,
      resize,
    },
  };
}

// The console's state: which board, its simulated model and shell, the
// output log, the input history, and the clock that runs while the panel is
// open. The model is rebuilt when the design, the warnings or the board
// change (the simulation starts over: the design it stood for is gone).

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Warning } from "../checks/types";
import type { Design } from "../design/types";
import type { Lang } from "../i18n/lang";
import { boardsIn, buildBoard, createShell } from "./console";
import type { SceneKnob, SceneValue, Shell, SimBoard, SimVisual } from "./types";

export type ConsoleLine = { kind: "in" | "out" | "note"; text: string };

const TICK_MS = 100;
const LOG_CAP = 400;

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
};

export function useConsole(design: Design, warnings: Warning[], lang: Lang, open: boolean, preferredBoard: string | null, onVisuals: (v: ReadonlyMap<string, SimVisual> | null) => void): ConsoleState {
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

  // A new shell (new board, design or restart) starts its log with its banner.
  useEffect(() => {
    setLines(shell ? shell.banner.map((text) => ({ kind: "note" as const, text })) : []);
  }, [shell]);

  const pushVisuals = useCallback(() => {
    if (!board || !open) {
      if (lastVisuals.current !== "") {
        lastVisuals.current = "";
        onVisuals(null);
      }
      return;
    }
    const v = board.visuals();
    const key = JSON.stringify([...v.entries()]);
    if (key !== lastVisuals.current) {
      lastVisuals.current = key;
      onVisuals(v);
    }
  }, [board, open, onVisuals]);

  // The clock runs only while the panel is open.
  useEffect(() => {
    if (!open || !board) {
      pushVisuals();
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
  }, [open, board, shell, append, pushVisuals]);

  const run = useCallback(
    (line: string) => {
      if (!shell) return;
      const text = line.replace(/\r?\n/g, " ");
      if (text.trim()) {
        history.current.push(text);
        if (history.current.length > 100) history.current.shift();
        setHistoryLength(history.current.length);
      }
      const out = shell.run(text);
      append([{ kind: "in", text: shell.prompt + text }, ...out.map((t) => ({ kind: "out" as const, text: t }))]);
      pushVisuals();
    },
    [shell, append, pushVisuals],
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
      dev.setScene(id, value);
      pushVisuals();
      setTickCount((n) => n + 1);
    },
    [board, pushVisuals],
  );

  return { boards, boardId, setBoardId: setChosen, board, shell, lines, run, clear, restart, recall, historyLength, setScene, tickCount };
}

// The real MicroPython's worker: it owns a SimBoard (built from the posted
// design) and the runtime, runs one message at a time, and posts back what
// the board prints and what its devices show. A running program blocks this
// thread (the port has no asyncify), so output and visuals are posted from
// inside the program's own calls (a print, a sleep), and Stop is the client
// terminating the worker. `createHandler` is the whole logic; the bottom of
// the file wires it to `self` when loaded as a worker, so node tests can
// drive the handler directly.

import type { Warning } from "../../checks/types";
import type { Design } from "../../design/types";
import { pinSetup } from "../../export/pinSetup";
import { CONSOLE } from "../../i18n/console";
import type { Lang } from "../../i18n/lang";
import { simModel } from "../model";
import type { SceneKnob, SceneValue, SimBoard, SimVisual } from "../types";
import { visualsKey } from "../types";
import { createRuntime, type Prompt, type Runtime, type RuntimeOptions } from "./runtime";

export type WorkerIn =
  | { type: "init"; design: Design; warnings: Warning[]; boardId: string; lang: Lang; wasmUrl: string }
  | { type: "line"; text: string }
  | { type: "program"; code: string }
  | { type: "scene"; partId: string; id: SceneKnob["id"]; value: SceneValue }
  | { type: "stop" };

export type WorkerOut =
  | { type: "ready"; banner: string[]; prompt: Prompt }
  /** Lines, joined with "\n" (output is batched). */
  | { type: "out"; text: string }
  | { type: "err"; text: string }
  | { type: "prompt"; prompt: Prompt }
  /** A program ended. One per program; a line ends with "prompt" instead. */
  | { type: "done" }
  | { type: "visuals"; entries: [string, SimVisual][] }
  | { type: "failed"; message: string };

/** How often output is sent while a program runs, and how often visuals at most. */
const OUT_EVERY_MS = 50;
const VISUALS_EVERY_MS = 100;
/** The board's clock while nothing runs (a program's sleeps advance it while one does). */
const IDLE_TICK_MS = 100;

export type HandlerOptions = {
  wait?: RuntimeOptions["wait"];
  /** Wall clock in ms; tests may fake it. */
  clock?: () => number;
  /** Ticks the board while idle; tests pass false. */
  idleClock?: boolean;
};

export function createHandler(post: (m: WorkerOut) => void, opts: HandlerOptions = {}) {
  const clock = opts.clock ?? (() => Date.now());
  let board: SimBoard | null = null;
  let rt: Runtime | null = null;
  let idle: ReturnType<typeof setInterval> | null = null;

  // Output, batched: consecutive lines of one stream go in one message.
  let pending: { type: "out" | "err"; lines: string[] }[] = [];
  let lastOut = 0;
  const flushOut = () => {
    for (const p of pending) post({ type: p.type, text: p.lines.join("\n") });
    pending = [];
    lastOut = clock();
  };
  const push = (type: "out" | "err", line: string) => {
    const last = pending[pending.length - 1];
    if (last?.type === type) last.lines.push(line);
    else pending.push({ type, lines: [line] });
    if (clock() - lastOut >= OUT_EVERY_MS) flushOut();
  };

  let lastVisualsKey = "";
  let lastVisuals = 0;
  const postVisuals = (force: boolean) => {
    if (!board) return;
    if (!force && clock() - lastVisuals < VISUALS_EVERY_MS) return;
    lastVisuals = clock();
    const entries = [...board.visuals().entries()];
    const key = visualsKey(entries);
    if (key === lastVisualsKey) return;
    lastVisualsKey = key;
    post({ type: "visuals", entries });
  };
  const activity = () => {
    if (pending.length && clock() - lastOut >= OUT_EVERY_MS) flushOut();
    postVisuals(false);
  };

  const init = async (msg: Extract<WorkerIn, { type: "init" }>) => {
    const m = CONSOLE[msg.lang];
    try {
      board = simModel(msg.design, msg.warnings, msg.boardId);
      rt = await createRuntime(board, {
        wasmUrl: msg.wasmUrl,
        onStdout: (l) => push("out", l),
        onStderr: (l) => push("err", l),
        onActivity: activity,
        wait: opts.wait,
      });
    } catch (e) {
      post({ type: "failed", message: e instanceof Error ? e.message : String(e) });
      board = null;
      rt = null;
      return;
    }
    const banner = [...rt.banner, m.realNote];
    const setup = pinSetup(msg.design, msg.boardId, msg.lang);
    if (setup) {
      try {
        rt.preRun(setup.code);
        banner.push(m.realPreRan(setup.filename));
      } catch (e) {
        const lines = (e instanceof Error ? e.message : String(e)).trim().split("\n");
        banner.push(m.realPreRunFailed(setup.filename, lines[lines.length - 1] ?? ""));
      }
    }
    pending = []; // anything the setup code printed belongs to no one
    post({ type: "ready", banner, prompt: rt.prompt });
    postVisuals(true);
    if (opts.idleClock !== false && !idle)
      idle = setInterval(() => {
        board?.tick(IDLE_TICK_MS);
        postVisuals(true);
      }, IDLE_TICK_MS);
  };

  const handleOne = async (msg: WorkerIn) => {
    switch (msg.type) {
      case "init":
        if (!rt) await init(msg);
        return;
      case "line":
        if (!rt) return;
        await rt.feedLine(msg.text);
        flushOut();
        post({ type: "prompt", prompt: rt.prompt });
        postVisuals(true);
        return;
      case "program":
        if (!rt) return;
        await rt.runProgram(msg.code);
        flushOut();
        post({ type: "done" });
        postVisuals(true);
        return;
      case "scene": {
        const dev = board?.devices.find((d) => d.part.id === msg.partId)?.device;
        dev?.setScene(msg.id, msg.value);
        postVisuals(true);
        return;
      }
      case "stop":
        // Nothing to do here: a program blocks this thread, so the client terminates the worker.
        return;
    }
  };

  // One message at a time, in order: a line sent while the runtime loads waits for it.
  let chain: Promise<void> = Promise.resolve();
  return {
    handle(msg: WorkerIn): Promise<void> {
      chain = chain.then(() => handleOne(msg)).catch((e) => {
        flushOut();
        post({ type: "failed", message: e instanceof Error ? e.message : String(e) });
      });
      return chain;
    },
    dispose() {
      if (idle) clearInterval(idle);
      idle = null;
      rt?.dispose();
      rt = null;
      board = null;
    },
  };
}

// As a worker: messages in from the client, out through postMessage.
type WorkerScope = { onmessage: ((e: MessageEvent<WorkerIn>) => void) | null; postMessage(m: WorkerOut): void };
if ("WorkerGlobalScope" in globalThis) {
  const scope = globalThis as unknown as WorkerScope;
  const handler = createHandler((m) => scope.postMessage(m));
  scope.onmessage = (e) => void handler.handle(e.data);
}

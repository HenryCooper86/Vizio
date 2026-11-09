// The panel's handle on the real MicroPython: a module worker (./worker.ts)
// that loads the WebAssembly port (about 0.8 MB with its glue and the board model) only when it
// is created, so nothing of it loads until the console picks the real
// shell for a Pico 2. Stop terminates the worker (a running program blocks
// its thread) and starts a fresh one, as a board's reset would.

import wasmUrl from "@micropython/micropython-webassembly-pyscript/micropython.wasm?url";
import type { Warning } from "../../checks/types";
import type { Design } from "../../design/types";
import type { Lang } from "../../i18n/lang";
import type { SceneKnob, SceneValue, SimVisual } from "../types";
import type { Prompt } from "./runtime";
import type { WorkerIn, WorkerOut } from "./worker";

export type { Prompt };

export type RealHooks = {
  onOut(line: string): void;
  onErr(line: string): void;
  onPrompt(prompt: Prompt): void;
  /** A program finished (or failed with its traceback). */
  onDone(): void;
  onVisuals(visuals: ReadonlyMap<string, SimVisual>): void;
  /** The worker couldn't start or broke; the shell is dead. */
  onFailed(message: string): void;
  /** Each time a worker is ready, the first and after each Stop. */
  onReady?(banner: string[], prompt: Prompt): void;
};

export interface RealShell {
  /** The first worker's banner; rejects if it fails to start. */
  readonly ready: Promise<string[]>;
  feed(text: string): void;
  run(code: string): void;
  /** Terminates the worker and starts a fresh one with the same design and scene. */
  stop(): void;
  setScene(partId: string, id: SceneKnob["id"], value: SceneValue): void;
  dispose(): void;
}

/** Whether this browser can run it: a module worker and WebAssembly. */
export function realSupported(): boolean {
  return typeof Worker === "function" && typeof WebAssembly === "object";
}

/** How long the first load may take before the console gives up on it. */
const LOAD_TIMEOUT_MS = 30_000;

export function realMicroPython(design: Design, warnings: Warning[], boardId: string, lang: Lang, hooks: RealHooks): RealShell {
  let worker: Worker | null = null;
  let disposed = false;
  let everReady = false;
  // The scene as set, replayed into a fresh worker after Stop.
  const scene = new Map<string, { partId: string; id: SceneKnob["id"]; value: SceneValue }>();

  let resolveReady!: (banner: string[]) => void;
  let rejectReady!: (e: Error) => void;
  const ready = new Promise<string[]>((res, rej) => {
    resolveReady = res;
    rejectReady = rej;
  });
  ready.catch(() => {}); // the hooks report it; an unawaited rejection is not an error
  let timer: ReturnType<typeof setTimeout> | null = null;

  const fail = (message: string) => {
    if (disposed) return;
    if (timer) clearTimeout(timer);
    worker?.terminate();
    worker = null;
    disposed = true;
    rejectReady(new Error(message));
    hooks.onFailed(message);
  };

  const onMessage = (m: WorkerOut) => {
    if (disposed) return;
    switch (m.type) {
      case "ready":
        if (timer) clearTimeout(timer);
        timer = null;
        if (!everReady) {
          everReady = true;
          resolveReady(m.banner);
        }
        hooks.onReady?.(m.banner, m.prompt);
        return;
      case "out":
        for (const l of m.text.split("\n")) hooks.onOut(l);
        return;
      case "err":
        for (const l of m.text.split("\n")) hooks.onErr(l);
        return;
      case "prompt":
        hooks.onPrompt(m.prompt);
        return;
      case "done":
        hooks.onDone();
        return;
      case "visuals":
        hooks.onVisuals(new Map(m.entries));
        return;
      case "failed":
        fail(m.message);
        return;
    }
  };

  const send = (m: WorkerIn) => {
    try {
      worker?.postMessage(m);
    } catch (e) {
      fail(e instanceof Error ? e.message : String(e));
    }
  };

  const start = () => {
    let w: Worker;
    try {
      w = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    } catch (e) {
      // Reported after the caller has its handle.
      queueMicrotask(() => fail(e instanceof Error ? e.message : String(e)));
      return;
    }
    worker = w;
    w.onmessage = (e: MessageEvent<WorkerOut>) => {
      if (worker === w) onMessage(e.data);
    };
    w.onerror = (e) => {
      e.preventDefault?.();
      if (worker === w) fail(e.message || "worker error");
    };
    w.onmessageerror = () => {
      if (worker === w) fail("message error");
    };
    send({ type: "init", design, warnings, boardId, lang, wasmUrl: new URL(wasmUrl, location.href).href });
    for (const s of scene.values()) send({ type: "scene", ...s });
    if (!everReady) timer = setTimeout(() => fail("timed out loading MicroPython"), LOAD_TIMEOUT_MS);
  };
  start();

  return {
    ready,
    feed: (text) => send({ type: "line", text }),
    run: (code) => send({ type: "program", code }),
    stop() {
      if (disposed) return;
      send({ type: "stop" });
      worker?.terminate();
      worker = null;
      start();
    },
    setScene(partId, id, value) {
      scene.set(`${partId}\u0000${id}`, { partId, id, value });
      send({ type: "scene", partId, id, value });
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      if (timer) clearTimeout(timer);
      worker?.terminate();
      worker = null;
    },
  };
}

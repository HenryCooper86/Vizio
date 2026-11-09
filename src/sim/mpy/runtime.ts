// Real MicroPython (the WebAssembly port) over a SimBoard: the REPL a line at
// a time, whole programs, and the pin setup code pre-run so its names exist.
// No DOM: it runs inside the console's worker, and node tests drive it
// directly.
//
// The port is built without asyncify: every call runs to completion on the
// calling thread and `time.sleep` busy-waits. A running program therefore
// blocks its thread; the worker that owns a runtime is terminated to stop
// one. `dispose()` can only cut a program that calls back into JS (a print,
// a sleep, a pin), which it does by scheduling a KeyboardInterrupt.

import { loadMicroPython, type MicroPython } from "@micropython/micropython-webassembly-pyscript/micropython.mjs";
import type { SimBoard } from "../types";
import { boardBridge, type BridgeOptions } from "./bridge";
import { SHIM_FILES, STARTUP_PY } from "./shims";

export type Prompt = ">>> " | "... ";

export type RuntimeOptions = {
  wasmUrl: string;
  onStdout(line: string): void;
  onStderr(line: string): void;
  /** Something a device shows may have changed (a pin write, a sleep's slice). */
  onActivity?: () => void;
  /** Waits wall time inside a sleep (tests pass a no-op). */
  wait?: BridgeOptions["wait"];
};

export interface Runtime {
  /** The REPL: one line, as typed (no prompt). Resolves when the REPL is waiting again. */
  feedLine(text: string): Promise<void>;
  /** The REPL's prompt now: ">>> ", or "... " inside a block. */
  readonly prompt: Prompt;
  /** Runs a whole program; a traceback goes to stderr. */
  runProgram(src: string): Promise<void>;
  /** Runs the pin setup code; throws its traceback when it fails. */
  preRun(setupCode: string): void;
  /** The port's own banner: its version line and the help line. */
  readonly banner: string[];
  dispose(): void;
}

const LF = 10;
const CR = 13;
const BACKSPACE = 8;
const PROMPT_RE = /(>>> |\.\.\. )( *)$/;

/**
 * The REPL's line editor takes printable ASCII only and drops other bytes, so
 * a character past ASCII is typed as its escape (é as \u00e9): the same
 * text inside a string literal, and in a comment it does no harm. Elsewhere
 * MicroPython would refuse the character anyway.
 */
export function asciiLine(text: string): string {
  let out = "";
  for (const ch of text) {
    const cp = ch.codePointAt(0)!;
    out += cp < 0x80 ? ch : cp <= 0xffff ? `\\u${cp.toString(16).padStart(4, "0")}` : `\\U${cp.toString(16).padStart(8, "0")}`;
  }
  return out;
}

export async function createRuntime(board: SimBoard, opts: RuntimeOptions): Promise<Runtime> {
  // The REPL echoes what it is fed and prints its prompts without a newline;
  // bytes are gathered here and split into lines, and the echo is dropped.
  let buf: number[] = [];
  let mode: "pass" | "echo" | "endOfEcho" = "pass";
  let disposed = false;
  const decoder = new TextDecoder();
  const take = (): string => {
    const s = decoder.decode(new Uint8Array(buf));
    buf = [];
    return s;
  };
  let capture: string[] | null = null; // the banner, while replInit prints it
  const emit = (line: string, to: (l: string) => void) => {
    const text = line.replace(/\r+$/, "");
    if (capture) {
      if (text.trim()) capture.push(text);
    } else if (!disposed) to(text);
  };
  const stdout = (data: string | Uint8Array) => {
    const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
    for (const c of bytes) {
      if (mode === "echo") continue;
      if (mode === "endOfEcho") {
        if (c === LF) mode = "pass";
        continue;
      }
      if (c === LF) emit(take(), opts.onStdout);
      else buf.push(c);
    }
  };
  // stderr is rare (the port prints tracebacks to stdout); keep it line-wise.
  let errBuf: number[] = [];
  const stderr = (data: string | Uint8Array) => {
    const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
    for (const c of bytes) {
      if (c === LF) {
        emit(decoder.decode(new Uint8Array(errBuf)), opts.onStderr);
        errBuf = [];
      } else errBuf.push(c);
    }
  };
  const flush = () => {
    if (buf.length) emit(take(), opts.onStdout);
    if (errBuf.length) {
      emit(decoder.decode(new Uint8Array(errBuf)), opts.onStderr);
      errBuf = [];
    }
  };

  const mp: MicroPython = await loadMicroPython({ url: opts.wasmUrl, stdout, stderr, linebuffer: false });
  const toJs = (v: unknown) => mp.PyProxy.toJs(v);
  mp.registerJsModule("vizio_board", boardBridge(board, { toJs, onActivity: opts.onActivity, wait: opts.wait }));
  try {
    mp.FS.mkdir("/lib");
  } catch {
    /* already there */
  }
  for (const [path, src] of Object.entries(SHIM_FILES)) mp.FS.writeFile(path, src);
  mp.runPython(STARTUP_PY);

  // The REPL's banner, printed by replInit, becomes ours.
  let prompt: Prompt = ">>> ";
  let indent = 0; // the REPL's auto-indent inside a block, cleared before each line
  const bannerLines: string[] = (capture = []);
  mp.replInit();
  capture = null;
  buf = []; // the first prompt

  // After a line: what's left unterminated is the next prompt (and any
  // auto-indent), maybe after a partial line the program printed.
  const settlePrompt = () => {
    const rest = take();
    const m = PROMPT_RE.exec(rest);
    if (!m) {
      if (rest) emit(rest, opts.onStdout);
      return;
    }
    const before = rest.slice(0, m.index);
    if (before) emit(before, opts.onStdout);
    prompt = m[1] as Prompt;
    indent = m[2].length;
  };

  // Lines run one at a time even if fed without awaiting.
  let queue: Promise<void> = Promise.resolve();
  const feedOne = async (text: string) => {
    if (disposed) return;
    mode = "echo";
    // Clear the auto-indent: one backspace takes a whole indent step, extra ones do nothing.
    for (let i = 0; i < indent; i++) await mp.replProcessCharWithAsyncify(BACKSPACE);
    // Control characters would drive the REPL (Ctrl-D resets, Ctrl-E pastes); a tab completes.
    const clean = asciiLine(text.replace(/\t/g, "    ").replace(/[\x00-\x1f\x7f]/g, ""));
    for (let i = 0; i < clean.length; i++) await mp.replProcessCharWithAsyncify(clean.charCodeAt(i));
    mode = "endOfEcho";
    await mp.replProcessCharWithAsyncify(CR);
    mode = "pass";
    if (!disposed) settlePrompt();
  };

  return {
    get prompt() {
      return prompt;
    },
    banner: bannerLines,
    feedLine(text: string) {
      const lines = text.split(/\r?\n/);
      queue = queue.then(async () => {
        for (const l of lines) await feedOne(l);
      });
      return queue;
    },
    runProgram(src: string) {
      queue = queue.then(async () => {
        if (disposed) return;
        try {
          await mp.runPythonAsync(src);
          flush();
        } catch (e) {
          flush();
          if (disposed) return;
          const text = e instanceof Error ? e.message : String(e);
          for (const line of text.replace(/\n+$/, "").split("\n")) emit(line, opts.onStderr);
        }
      });
      return queue;
    },
    preRun(setupCode: string) {
      mp.runPython(setupCode);
      flush();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      // Cuts a running program at its next bytecode jump, if it is running on this thread.
      mp._module._mp_sched_keyboard_interrupt?.();
    },
  };
}

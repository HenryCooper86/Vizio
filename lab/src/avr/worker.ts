// The AVR worker: a `worker_thread` that owns an emulated Uno or Nano and the
// SimBoard its devices live on, so the emulator calls the device models
// synchronously on its own cycle clock. Bundled on its own as
// lab/dist/avr-worker.mjs (lab/vite.config.ts); the session starts it with
// ./host.ts. `createAvrHandler` is the whole logic, driven directly by tests.

import { parentPort, workerData } from "node:worker_threads";
import { runChecks } from "../../../src/checks";
import { simModel } from "../../../src/sim/model";
import type { Drive, SimBoard } from "../../../src/sim/types";
import { variantOf, type AvrVariant } from "./pins";
import type { AvrIn, AvrOut } from "./protocol";
import { createAvrRunner, type AvrRunner } from "./runner";

/** Pins and visuals go out at most this often (wall time), and only when changed. */
export const REPORT_MS = 100;

export type AvrHandler = {
  handle(msg: AvrIn): void;
  /** Stop the AVR and the report timer. */
  dispose(): void;
  /** The runner, once a design has built a board (tests). */
  runner(): AvrRunner | null;
  board(): SimBoard | null;
};

export function createAvrHandler(
  post: (msg: AvrOut) => void,
  opts: { reportMs?: number } = {},
): AvrHandler {
  let board: SimBoard | null = null;
  let variant: AvrVariant | null = null;
  let runner: AvrRunner | null = null;
  let hex: string | null = null;
  let wantRunning = false;
  const pending = new Map<string, Drive>();
  let lastVisuals = "";

  const report = () => {
    if (pending.size) {
      post({ type: "pins", pins: [...pending] });
      pending.clear();
    }
    if (!board) return;
    const visuals = [...board.visuals()];
    const text = JSON.stringify(visuals);
    if (text !== lastVisuals) {
      lastVisuals = text;
      post({ type: "visuals", visuals });
    }
  };
  const timer = setInterval(report, opts.reportMs ?? REPORT_MS);
  timer.unref?.();

  const makeRunner = (b: SimBoard, v: AvrVariant) =>
    createAvrRunner({
      board: b,
      variant: v,
      onSerial: (bytes) => post({ type: "serial", bytes }),
      onSpeed: (x, capacity) => post({ type: "speed", x, capacity }),
      onNote: (message) => post({ type: "note", message }),
      onPins: (changes) => {
        for (const c of changes) pending.set(c.pin, c.drive);
      },
    });

  const design = (msg: Extract<AvrIn, { type: "design" }>) => {
    const part = msg.design.parts.find((p) => p.id === msg.boardId);
    const v = part ? variantOf(part.type) : null;
    if (!part || !v)
      throw new Error(
        `${String(msg.boardId)} is not an Uno or a Nano in this design`,
      );
    const next = simModel(msg.design, runChecks(msg.design), part.id);
    // The world the maker set (a distance, a pressed button) carries over to the rebuilt devices.
    if (board) {
      for (const sd of board.devices) {
        const now = next.devices.find((x) => x.part.id === sd.part.id)?.device;
        if (sd.device && now)
          for (const k of sd.device.scene) now.setScene(k.id, k.value);
      }
    }
    board = next;
    if (runner && v === variant) runner.setBoard(next);
    else {
      runner?.stop();
      variant = v;
      runner = makeRunner(next, v);
      if (hex !== null) runner.load(hex);
      if (wantRunning) runner.start();
    }
    lastVisuals = "";
    post({ type: "board", variant: v });
  };

  const need = () => {
    if (!runner) throw new Error("No board yet: send a design first");
    return runner;
  };

  return {
    handle(msg) {
      try {
        switch (msg.type) {
          case "design":
            design(msg);
            break;
          case "load": {
            const bytes = need().load(String(msg.hex));
            hex = msg.hex;
            post({ type: "loaded", bytes });
            break;
          }
          case "start":
            wantRunning = true;
            need().start();
            break;
          case "stop":
            wantRunning = false;
            runner?.stop();
            report();
            break;
          case "reset":
            need().reset();
            break;
          case "serial":
            need().serialWrite(
              msg.bytes instanceof Uint8Array ? msg.bytes : new Uint8Array(0),
            );
            break;
          case "scene": {
            const sd = board?.devices.find((x) => x.part.id === msg.partId);
            sd?.device?.setScene(msg.id, msg.value);
            break;
          }
          default:
            throw new Error(
              `The AVR worker has no message ${JSON.stringify((msg as { type?: unknown }).type)}`,
            );
        }
      } catch (e) {
        const during = typeof msg?.type === "string" ? msg.type : "worker";
        post({
          type: "error",
          during: during as AvrIn["type"],
          message: e instanceof Error ? e.message : String(e),
        });
      }
    },
    dispose() {
      clearInterval(timer);
      runner?.stop();
    },
    runner: () => runner,
    board: () => board,
  };
}

// Started by ./host.ts as a worker thread: serve the session on the parent port.
if (
  parentPort &&
  (workerData as { vizioAvr?: unknown } | null)?.vizioAvr === true
) {
  const port = parentPort;
  const handler = createAvrHandler((msg) => port.postMessage(msg));
  port.on("message", (msg: AvrIn) => handler.handle(msg));
}

// The session's side of the AVR worker: start lab/dist/avr-worker.mjs (built
// next to companion.mjs by lab/vite.config.ts) as a worker thread and talk to
// it in ./protocol.ts's messages.

import { Worker } from "node:worker_threads";
import type { AvrIn, AvrOut } from "./protocol";

export const AVR_WORKER_FILE = "avr-worker.mjs";

export type AvrWorker = {
  send(msg: AvrIn): void;
  /** End the worker and the AVR in it. */
  terminate(): Promise<void>;
};

/**
 * Start the AVR worker. `url` defaults to avr-worker.mjs beside this module,
 * which is where it sits in the bundle (lab/dist, and /opt/vizio in the image).
 */
export function spawnAvrWorker(
  onMessage: (msg: AvrOut) => void,
  url: URL = new URL(`./${AVR_WORKER_FILE}`, import.meta.url),
): AvrWorker {
  const worker = new Worker(url, { workerData: { vizioAvr: true } });
  worker.on("message", (msg: AvrOut) => onMessage(msg));
  worker.on("error", (e) =>
    onMessage({
      type: "error",
      during: "worker",
      message: e instanceof Error ? e.message : String(e),
    }),
  );
  return {
    send: (msg) => worker.postMessage(msg),
    async terminate() {
      await worker.terminate();
    },
  };
}

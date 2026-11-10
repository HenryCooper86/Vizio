// The board's device nodes inside the container: `/dev/i2c-<bus>` as empty
// placeholders (so `ls /dev/i2c*` shows the bus the setup file names; the
// I²C itself goes through the bridge), and a serial port per header UART made
// by `lab/bin/vizio-tty`. Making them needs root in the container; anywhere
// else (a test on macOS, the bundle run by hand) each step logs why it
// couldn't and the session carries on without that node.

import { spawn, type ChildProcessByStdio } from "node:child_process";
import { rmSync, writeFileSync } from "node:fs";
import type { Readable, Writable } from "node:stream";

export type UartPort = {
  device: string;
  /** Send bytes into the port; dropped when the helper is behind. */
  write(bytes: Uint8Array): void;
  close(): void;
};

/** What a session asks of the node layer; tests pass a fake. */
export interface DevLayer {
  /** Make the placeholders; the returned function removes them again. */
  i2c(buses: number[]): () => void;
  /**
   * Make a serial port named `device`: the port, "busy" when another session
   * holds that name, or null when it can't be made here.
   */
  uart(device: string): Promise<UartPort | "busy" | null>;
}

/**
 * A device name has one owner at a time. Two sessions on one board type both
 * want /dev/ttyAMA0; a second helper would re-point the link under the first
 * session's open port, and its exit would remove the link from under it. So
 * the second session gets no port, and nothing re-points when the owner lets
 * go: a later rebuild of the second session may then take it.
 */
export function oneOwnerPerUart(inner: DevLayer): DevLayer {
  const held = new Set<string>();
  return {
    i2c: (buses) => inner.i2c(buses),
    async uart(device) {
      if (held.has(device)) return "busy";
      held.add(device); // taken before the await, so a racing session sees it
      const port = await inner.uart(device).catch(() => null);
      if (!port || port === "busy") {
        held.delete(device);
        return port;
      }
      let closed = false;
      return {
        device,
        write: (bytes) => port.write(bytes),
        close() {
          if (closed) return;
          closed = true;
          port.close();
          held.delete(device);
        },
      };
    },
  };
}

/** How long the helper has to say it made the link. */
const READY_MS = 3000;
/** The most of the helper's stderr kept, for the log line when it fails. */
const ERR_CAP = 4096;

export function devLayer(opts: { helper: string; log: (msg: string) => void }): DevLayer {
  // Several sessions may want one bus: the placeholder stays until the last lets go.
  const held = new Map<number, number>();
  return {
    i2c(buses) {
      const mine: number[] = [];
      for (const bus of buses) {
        const path = `/dev/i2c-${bus}`;
        const n = held.get(bus) ?? 0;
        if (n === 0)
          try {
            writeFileSync(path, "", { flag: "w", mode: 0o666 });
          } catch (e) {
            opts.log(`dev: could not make ${path}: ${e instanceof Error ? e.message : String(e)}`);
            continue;
          }
        held.set(bus, n + 1);
        mine.push(bus);
      }
      let released = false;
      return () => {
        if (released) return;
        released = true;
        for (const bus of mine) {
          const n = (held.get(bus) ?? 1) - 1;
          if (n > 0) held.set(bus, n);
          else {
            held.delete(bus);
            rmSync(`/dev/i2c-${bus}`, { force: true });
          }
        }
      };
    },

    uart(device) {
      return new Promise((resolve) => {
        let child: ChildProcessByStdio<Writable, Readable, Readable>;
        try {
          child = spawn("python3", [opts.helper, device], { stdio: ["pipe", "pipe", "pipe"] });
        } catch (e) {
          opts.log(`dev: could not start the tty helper for ${device}: ${e instanceof Error ? e.message : String(e)}`);
          resolve(null);
          return;
        }
        let settled = false;
        let err = "";
        const fail = (why: string) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          opts.log(`dev: could not make ${device}: ${why}`);
          child.kill("SIGTERM");
          resolve(null);
        };
        const timer = setTimeout(() => fail("the tty helper never said ready"), READY_MS);
        child.on("error", (e) => fail(e.message));
        child.on("exit", (code) => fail(`the tty helper ended (${code ?? "signal"}): ${err.trim().split("\n").pop() ?? ""}`));
        // Bytes the maker writes to the port: the LD19 takes no commands, so
        // they are read and dropped.
        child.stdout.resume();
        child.stdin.on("error", () => {});
        child.stderr.setEncoding("utf8");
        child.stderr.on("data", (s: string) => {
          err = (err + s).slice(-ERR_CAP);
          if (settled || !/^ready /m.test(err)) return;
          settled = true;
          clearTimeout(timer);
          resolve({
            device,
            write(bytes) {
              // A helper that can't keep up (nobody reading the port and its
              // buffer full) drops; the pipe never grows without end.
              if (child.stdin.writable && !child.stdin.writableNeedDrain) child.stdin.write(bytes);
            },
            close() {
              child.stdin.end();
              child.kill("SIGTERM");
            },
          });
        });
      });
    },
  };
}

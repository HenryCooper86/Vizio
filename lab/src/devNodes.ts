// The board's device nodes inside the container: `/dev/i2c-<bus>` and
// `/dev/video<n>` as empty placeholders (so `ls /dev/i2c*` shows the bus the
// setup file names and `ls /dev/video*` the cabled camera; the I²C and the
// frames themselves go through the bridge), a serial port per header UART made
// by `lab/bin/vizio-tty`, and the battery's power-supply files. Making them
// needs root in the container; anywhere else (a test on macOS, the bundle run
// by hand) each step logs why it couldn't and the session carries on without
// that node.

import { spawn, type ChildProcessByStdio } from "node:child_process";
import { mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Readable, Writable } from "node:stream";

export type UartPort = {
  device: string;
  /** Send bytes into the port; dropped when the helper is behind. */
  write(bytes: Uint8Array): void;
  /** Bytes the maker's code wrote to the port (one listener; a later call replaces it). */
  onData?(cb: (bytes: Uint8Array) => void): void;
  close(): void;
};

/** A battery that powers the board, as `/sys/class/power_supply/<name>/` shows one. */
export type BatteryFiles = { volts: number; charge: number; discharging: boolean };

/** What a session asks of the node layer; tests pass a fake. */
export interface DevLayer {
  /** Make the placeholders; the returned function removes them again. */
  i2c(buses: number[]): () => void;
  /** `/dev/video0` … `/dev/video<count-1>` placeholders; the returned function removes them again. */
  video?(count: number): () => void;
  /**
   * Write (or, with null, remove) session `n`'s battery files; returns the
   * power-supply class directory to export as VIZIO_POWER_SUPPLY, or null.
   */
  battery?(n: number, files: BatteryFiles | null): string | null;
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
 * go: a later rebuild of the second session may then take it, and the session
 * itself tries once more after the linger (BUSY_RETRY_MS, R142), which is what
 * gives a reloaded page its port back.
 */
export function oneOwnerPerUart(inner: DevLayer): DevLayer {
  const held = new Set<string>();
  return {
    i2c: (buses) => inner.i2c(buses),
    video: inner.video ? (count) => inner.video!(count) : undefined,
    battery: inner.battery ? (n, files) => inner.battery!(n, files) : undefined,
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
        onData: (cb) => port.onData?.(cb),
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

/**
 * Where the battery files go. The container's /sys is sysfs, mounted
 * read-only, and no file can be made in it (not even by root), so the class
 * directory is a tree under the run directory, one per session, and the
 * shell gets its path as VIZIO_POWER_SUPPLY; the lab's Python reads it there
 * (lab/README.md, "Battery").
 */
export const POWER_SUPPLY_NAME = "vizio-battery";

export function devLayer(opts: { helper: string; log: (msg: string) => void; runDir?: string; devDir?: string }): DevLayer {
  const dev = opts.devDir ?? "/dev";
  // Several sessions may want one node: the placeholder stays until the last lets go.
  const held = new Map<string, number>();
  const placeholders = (paths: string[]) => {
    const mine: string[] = [];
    for (const path of paths) {
      const n = held.get(path) ?? 0;
      if (n === 0)
        try {
          writeFileSync(path, "", { flag: "w", mode: 0o666 });
        } catch (e) {
          opts.log(`dev: could not make ${path}: ${e instanceof Error ? e.message : String(e)}`);
          continue;
        }
      held.set(path, n + 1);
      mine.push(path);
    }
    let released = false;
    return () => {
      if (released) return;
      released = true;
      for (const path of mine) {
        const n = (held.get(path) ?? 1) - 1;
        if (n > 0) held.set(path, n);
        else {
          held.delete(path);
          rmSync(path, { force: true });
        }
      }
    };
  };
  return {
    i2c: (buses) => placeholders(buses.map((bus) => join(dev, `i2c-${bus}`))),
    video: (count) => placeholders(Array.from({ length: Math.max(0, Math.min(count, 16)) }, (_, i) => join(dev, `video${i}`))),

    battery(n, files) {
      if (!opts.runDir) return null;
      const root = join(opts.runDir, `session-${n}`, "power_supply");
      const dir = join(root, POWER_SUPPLY_NAME);
      try {
        if (!files) {
          // The path is still the shell's VIZIO_POWER_SUPPLY: a later design may put a battery there.
          rmSync(join(opts.runDir, `session-${n}`), { recursive: true, force: true });
          return root;
        }
        mkdirSync(dir, { recursive: true, mode: 0o755 });
        // The kernel's power-supply class: voltage_now in µV, capacity in %,
        // status and type as words (Documentation/ABI/testing/sysfs-class-power).
        const put = (name: string, value: string) => {
          const tmp = join(dir, `.${name}.tmp`);
          writeFileSync(tmp, `${value}\n`, { mode: 0o644 });
          renameSync(tmp, join(dir, name));
        };
        put("type", "Battery");
        put("present", "1");
        put("voltage_now", String(Math.round(files.volts * 1_000_000)));
        put("capacity", String(Math.round(Math.min(100, Math.max(0, files.charge)))));
        put("status", files.discharging ? "Discharging" : "Not charging");
        return root;
      } catch (e) {
        opts.log(`dev: could not write the battery files in ${dir}: ${e instanceof Error ? e.message : String(e)}`);
        return null;
      }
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
        // Bytes the maker writes to the port: to the serial device on the
        // board's TX, when there is one; otherwise read and dropped (the
        // LD19 takes no commands).
        let listener: ((bytes: Uint8Array) => void) | null = null;
        child.stdout.on("data", (chunk: Buffer) => {
          try {
            listener?.(new Uint8Array(chunk));
          } catch (e) {
            opts.log(`dev: ${device}: ${e instanceof Error ? e.message : String(e)}`);
          }
        });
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
            onData(cb) {
              listener = cb;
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

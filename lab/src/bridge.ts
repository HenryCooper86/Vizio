// The board bridge: what Python in the lab's shell talks to for GPIO, PWM and
// I²C. `createBridge` is the whole logic, a pure request → reply over the
// session's SimBoard; `serveBridge` puts it on a Unix socket, newline-delimited
// JSON, any number of clients (one per Python process). The ops, their fields
// and the errors are the table in docs/superpowers/plans/2026-11-10-vizio-lab.md.
//
// Pin state (mode, pull, the level last written) belongs to the board, not to
// one client: two Python processes see one header, as on a real board. It is
// kept by physical pin, so a design update that rebuilds the SimBoard keeps
// what the code set up and drives it again onto the new board.

import { mkdirSync, chmodSync, rmSync } from "node:fs";
import { createServer, type Server, type Socket } from "node:net";
import { dirname } from "node:path";
import type { Drive, Level, SimBoard, SimDevice } from "../../src/sim/types";
import type { HeaderPin, LabBoard, LabI2c } from "./boards";
import { PinError, headerById, headerPin, setupPinFor } from "./pins";

export type BridgeErrorType = "OSError" | "FileNotFoundError" | "ValueError" | "RuntimeError";
export type BridgeRequest = { id?: unknown; op?: unknown; [field: string]: unknown };
export type BridgeReply =
  | ({ id: number | null; ok: true } & Record<string, unknown>)
  | { id: number | null; ok: false; error: { type: BridgeErrorType; errno: number | null; message: string } };

class BridgeError extends Error {
  constructor(
    readonly type: BridgeErrorType,
    message: string,
    readonly errno: number | null = null,
  ) {
    super(message);
  }
}

const noBus = (bus: number) => new BridgeError("FileNotFoundError", `[Errno 2] No such file or directory: '/dev/i2c-${bus}'`, 2);
const remoteIo = () => new BridgeError("OSError", "[Errno 121] Remote I/O error", 121);

type PinState = { mode: "in" | "out"; pull: "up" | "down" | null; level: Level; pwm: Drive | null };

export type Bridge = {
  handle(req: BridgeRequest): BridgeReply;
  /** Point the bridge at a rebuilt board; what the code set up is driven again. */
  setBoard(board: SimBoard, lab: LabBoard): void;
};

export function createBridge(board: SimBoard, lab: LabBoard): Bridge {
  let b = board;
  let l = lab;
  const state = new Map<number, PinState>(); // by physical header pin

  const pinOf = (req: BridgeRequest): HeaderPin => headerPin(l, req.pin, req.numbering);
  const wired = (h: HeaderPin) => setupPinFor(b.setup.pins, h)?.boardPin ?? null;
  const drive = (h: HeaderPin, d: Drive) => {
    const bp = wired(h);
    // An unwired pin writes nothing, as the scripted shells do.
    if (bp) b.write(bp, d);
  };

  /** The HC-SR04 whose Trig this board pin reaches, with the board pin its Echo reaches. */
  const sonarOn = (boardPin: string): { sd: SimDevice; echo: string | null } | null => {
    for (const sd of b.devices) {
      if (!sd.device || sd.device.type !== "hc-sr04") continue;
      if (!sd.pins.some((p) => p.devicePin === "trig" && p.boardPin.boardPin === boardPin)) continue;
      return { sd, echo: sd.pins.find((p) => p.devicePin === "echo")?.boardPin.boardPin ?? null };
    }
    return null;
  };

  const busOf = (req: BridgeRequest): LabI2c => {
    const n = req.bus;
    if (typeof n !== "number" || !Number.isInteger(n)) throw new BridgeError("ValueError", "The I2C bus is a whole number");
    const bus = l.i2c.find((x) => x.bus === n);
    if (!bus) throw noBus(n);
    return bus;
  };
  /** The simulated bus devices whose SDA and SCL both reach this bus's header pins. */
  const onBus = (bus: LabI2c) => {
    const out: NonNullable<SimDevice["device"]>[] = [];
    for (const sd of b.devices) {
      const d = sd.device;
      if (!d?.i2c || out.includes(d)) continue;
      const at = new Set(sd.pins.map((p) => p.boardPin.boardPin));
      if (at.has(bus.sda) && at.has(bus.scl)) out.push(d);
    }
    return out;
  };
  const addrOf = (req: BridgeRequest): number => {
    const a = req.addr;
    if (typeof a !== "number" || !Number.isInteger(a) || a < 0 || a > 0x7f)
      throw new BridgeError("ValueError", `Invalid I2C address: ${String(a)}`);
    return a;
  };
  const deviceAt = (bus: LabI2c, addr: number) => {
    const d = onBus(bus).find((x) => x.i2c!.address === addr);
    if (!d) throw remoteIo();
    return d.i2c!;
  };
  const byteList = (v: unknown, what: string): number[] => {
    if (!Array.isArray(v) || v.some((x) => typeof x !== "number" || !Number.isInteger(x)))
      throw new BridgeError("ValueError", `${what} must be a list of whole numbers`);
    if (v.length > 256) throw new BridgeError("ValueError", `${what} is longer than 256 bytes`);
    return v.map((x: number) => x & 0xff);
  };

  const ops: Record<string, (req: BridgeRequest) => Record<string, unknown>> = {
    hello: () => ({
      board: l.type,
      language: b.language,
      pins: b.setup.pins.map((sp) => {
        const h = headerById(l, sp.boardPin);
        return {
          id: sp.boardPin,
          number: h?.physical ?? null,
          bcm: h?.bcm ?? null,
          name: sp.name,
          mode: sp.mode,
          partners: sp.partners,
        };
      }),
      i2c: l.i2c.map((x) => ({ bus: x.bus })),
    }),

    "gpio.setup": (req) => {
      const h = pinOf(req);
      if (req.mode !== "in" && req.mode !== "out") throw new BridgeError("ValueError", "An invalid direction was passed to setup()");
      const pull = req.pull === "up" || req.pull === "down" ? req.pull : null;
      if (req.pull !== undefined && req.pull !== null && pull === null)
        throw new BridgeError("ValueError", "Invalid value for pull_up_down - should be either PUD_OFF, PUD_UP or PUD_DOWN");
      const was = state.get(h.physical);
      if (req.mode === "out") {
        // Without `initial` an output keeps the level it had, or drives low,
        // as a Pi's pin does once its direction is set.
        const level: Level =
          req.initial === 1 || req.initial === true ? 1 : req.initial === 0 || req.initial === false ? 0 : was?.mode === "out" ? was.level : 0;
        state.set(h.physical, { mode: "out", pull: null, level, pwm: null });
        drive(h, { kind: "level", level });
      } else {
        state.set(h.physical, { mode: "in", pull, level: 0, pwm: null });
        // An output turned into an input lets go of the net.
        if (was?.mode === "out") drive(h, { kind: "float" });
      }
      return {};
    },

    "gpio.write": (req) => {
      const h = pinOf(req);
      if (req.level !== 0 && req.level !== 1 && req.level !== true && req.level !== false)
        throw new BridgeError("ValueError", "The level is 0 or 1");
      const level: Level = req.level === 1 || req.level === true ? 1 : 0;
      const was = state.get(h.physical);
      const before: Level = was?.mode === "out" && !was.pwm ? was.level : 0;
      state.set(h.physical, { mode: "out", pull: null, level, pwm: null });
      drive(h, { kind: "level", level });
      const bp = wired(h);
      if (!bp || !(before === 1 && level === 0)) return {};
      // This write ended a Trig pulse: the sonar ranged, and its Echo pulse
      // is the answer, so Python can raise the echo pin's edges on time.
      const sonar = sonarOn(bp);
      if (!sonar || !sonar.echo) return {};
      const echo = headerById(l, sonar.echo);
      if (!echo) return {};
      const us = sonar.sd.device!.pulse?.("echo", b.now()) ?? 0;
      return { echo: { pin: echo.physical, bcm: echo.bcm, us } };
    },

    "gpio.read": (req) => {
      const h = pinOf(req);
      const s = state.get(h.physical);
      // An output reads back the level it drives, as the pad does.
      if (s?.mode === "out") return { level: s.pwm ? 0 : s.level };
      const pull = s?.pull ?? null;
      const bp = wired(h);
      // Nothing wired: the pin sits at whatever its pull gives.
      return { level: bp ? b.read(bp, pull) : pull === "up" ? 1 : 0 };
    },

    "pwm.set": (req) => {
      const h = pinOf(req);
      if (req.duty === null || req.duty === undefined) {
        state.set(h.physical, { mode: "out", pull: null, level: 0, pwm: null });
        drive(h, { kind: "level", level: 0 });
        return {};
      }
      const hz = req.hz;
      const duty = req.duty;
      if (typeof hz !== "number" || !Number.isFinite(hz) || hz <= 0) throw new BridgeError("ValueError", "frequency must be greater than 0");
      if (typeof duty !== "number" || !Number.isFinite(duty) || duty < 0 || duty > 1)
        throw new BridgeError("ValueError", "duty must be from 0 to 1");
      const d: Drive = { kind: "pwm", freqHz: hz, duty };
      state.set(h.physical, { mode: "out", pull: null, level: 0, pwm: d });
      drive(h, d);
      return {};
    },

    "i2c.scan": (req) => {
      const bus = busOf(req);
      return { addresses: [...new Set(onBus(bus).map((d) => d.i2c!.address))].sort((x, y) => x - y) };
    },

    "i2c.write": (req) => {
      const bus = busOf(req);
      const dev = deviceAt(bus, addrOf(req));
      dev.write(byteList(req.bytes, "bytes"), b.now());
      return {};
    },

    "i2c.read": (req) => {
      const bus = busOf(req);
      const dev = deviceAt(bus, addrOf(req));
      const n = req.n;
      if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > 256) throw new BridgeError("ValueError", "n is a whole number from 0 to 256");
      const reg = req.reg;
      if (reg !== null && reg !== undefined && (typeof reg !== "number" || !Number.isInteger(reg)))
        throw new BridgeError("ValueError", "reg is a whole number or null");
      const bytes = dev.read(n, typeof reg === "number" ? reg & 0xff : undefined, b.now());
      return { bytes: bytes.slice(0, n).map((x) => x & 0xff) };
    },
  };

  return {
    handle(req) {
      const id = typeof req.id === "number" && Number.isInteger(req.id) ? req.id : null;
      try {
        const op = typeof req.op === "string" && Object.hasOwn(ops, req.op) ? ops[req.op] : null;
        if (!op) throw new BridgeError("RuntimeError", `Vizio Lab's bridge has no operation ${JSON.stringify(req.op)}`);
        return { id, ok: true, ...op(req) };
      } catch (e) {
        if (e instanceof BridgeError) return { id, ok: false, error: { type: e.type, errno: e.errno, message: e.message } };
        if (e instanceof PinError) return { id, ok: false, error: { type: "ValueError", errno: null, message: e.message } };
        return { id, ok: false, error: { type: "RuntimeError", errno: null, message: e instanceof Error ? e.message : String(e) } };
      }
    },
    setBoard(board2, lab2) {
      b = board2;
      l = lab2;
      // Drive the outputs the code holds onto the new board. A pin that no
      // longer exists is forgotten: it reads 0 and drives nothing.
      for (const [physical, s] of [...state]) {
        const h = l.pins.find((p) => p.physical === physical);
        if (!h) {
          state.delete(physical);
          continue;
        }
        if (s.mode === "out") drive(h, s.pwm ?? { kind: "level", level: s.level });
      }
    },
  };
}

/** The most a client may send without a newline: a request is a few hundred bytes. */
const LINE_CAP = 64 * 1024;

export type BridgeServer = { close(): Promise<void> };

/**
 * Serve a bridge on a Unix socket. The socket file is made world-writable:
 * the companion runs as root and the shell as the board's user, and the
 * socket lives inside the container only.
 */
export function serveBridge(path: string, bridge: Pick<Bridge, "handle">, log: (msg: string) => void = () => {}): Promise<BridgeServer> {
  const sockets = new Set<Socket>();
  const server: Server = createServer((sock) => {
    sockets.add(sock);
    sock.setEncoding("utf8");
    let buf = "";
    sock.on("data", (chunk: string) => {
      buf += chunk;
      let nl: number;
      while ((nl = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line) continue;
        let reply: BridgeReply;
        try {
          const req = JSON.parse(line) as unknown;
          reply =
            req && typeof req === "object" && !Array.isArray(req)
              ? bridge.handle(req as BridgeRequest)
              : { id: null, ok: false, error: { type: "RuntimeError", errno: null, message: "A request is a JSON object" } };
        } catch {
          reply = { id: null, ok: false, error: { type: "RuntimeError", errno: null, message: "A request is one line of JSON" } };
        }
        sock.write(`${JSON.stringify(reply)}\n`);
      }
      if (buf.length > LINE_CAP) {
        log("bridge: a client sent an over-long line; closing it");
        sock.destroy();
      }
    });
    sock.on("error", () => sock.destroy());
    sock.on("close", () => sockets.delete(sock));
  });
  return new Promise((resolve, reject) => {
    try {
      mkdirSync(dirname(path), { recursive: true, mode: 0o755 });
      rmSync(path, { force: true });
    } catch (e) {
      reject(e);
      return;
    }
    server.once("error", reject);
    server.listen(path, () => {
      server.off("error", reject);
      try {
        chmodSync(path, 0o666);
      } catch (e) {
        log(`bridge: could not open ${path} to every user: ${e instanceof Error ? e.message : String(e)}`);
      }
      resolve({
        close: () =>
          new Promise<void>((done) => {
            for (const s of sockets) s.destroy();
            server.close(() => {
              rmSync(path, { force: true });
              done();
            });
          }),
      });
    });
  });
}

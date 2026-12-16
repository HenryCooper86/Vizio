// The board bridge: what code in the lab's shell talks to for GPIO, PWM, ADC,
// pulses, I²C, UART, cameras and power rails. `createBridge` is the whole
// logic, a pure request → reply over the session's SimBoard; `serveBridge`
// puts it on a Unix socket and `serveBridgeTcp` on 127.0.0.1 (MicroPython's
// unix port has no AF_UNIX), newline-delimited JSON, any number of clients
// (one per process). The ops, their fields and the errors are the table in
// lab/README.md.
//
// Pin state (mode, pull, the level last written) belongs to the board, not to
// one client: two processes see one header, as on a real board. It is kept by
// the board's pin id, so a design update that rebuilds the SimBoard keeps what
// the code set up and drives it again onto the new board.
//
// A family can add ops of its own (the AVR's `avr.*`), which may answer later
// (a Promise) or stream events to the client that asked (`avr.attach`):
// those go through `serve`, which the socket servers call.

import { mkdirSync, chmodSync, rmSync } from "node:fs";
import { createServer, type AddressInfo, type Server, type Socket } from "node:net";
import { dirname } from "node:path";
import { onboardPin } from "../../src/sim/py/common";
import { spiBusExchange } from "../../src/sim/spiBus";
import { stripOn } from "../../src/sim/py/pixels";
import { Ws2812SpiDecoder } from "./ws2812Spi";
import type { Device, Drive, Level, SimBoard, SimDevice } from "../../src/sim/types";
import type { HeaderPin, LabBoard, LabI2c } from "./boards";
import { cameraModel } from "./cameras";
import { PinError, headerById, headerPin, setupPinFor } from "./pins";

export type BridgeErrorType = "OSError" | "FileNotFoundError" | "ValueError" | "RuntimeError";
export type BridgeRequest = { id?: unknown; op?: unknown; [field: string]: unknown };
export type BridgeReply =
  | ({ id: number | null; ok: true } & Record<string, unknown>)
  | { id: number | null; ok: false; error: { type: BridgeErrorType; errno: number | null; message: string } };

export class BridgeError extends Error {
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

/** The client a request came from, for an op that streams events back to it. */
export type BridgeClient = {
  /** Send one line that isn't a reply (an `{"event": …}`); dropped once the client has gone. */
  push(line: Record<string, unknown>): void;
  onClose(cb: () => void): void;
};
export type BridgeOp = (req: BridgeRequest, client: BridgeClient | null) => Record<string, unknown> | Promise<Record<string, unknown>>;

export type Bridge = {
  /** Answer a request at once (the board ops; a family's own ops answer only through `serve`). */
  handle(req: BridgeRequest): BridgeReply;
  /** Answer any request, a family's own ops included; those may answer later. */
  serve(req: BridgeRequest, client: BridgeClient | null): BridgeReply | Promise<BridgeReply>;
  /** Point the bridge at a rebuilt board; what the code set up is driven again. */
  setBoard(board: SimBoard, lab: LabBoard): void;
};

/** How long an HC-SR04 echo a Trig write worked out stays there for `gpio.pulse` to time (model ms). */
const ECHO_HOLD_MS = 100;
/** The most UARTs a session's code may hold open at once. */
const MAX_UARTS = 16;
/** The most bytes one `uart.write` or `uart.read` moves. */
const UART_CHUNK = 4096;
/** The most bytes one `i2c.write` carries. */
const I2C_WRITE_MAX = 4096;
/**
 * The most bytes one `spi.transfer` moves (R209): its request must fit in `LINE_CAP` as JSON, so a port sends a
 * longer write (a 240x320 RGB565 frame is 153,600 bytes) in pieces of this many, its CS held low between them.
 */
export const SPI_CHUNK = 8192;

const errorReply = (id: number | null, e: unknown): BridgeReply => {
  if (e instanceof BridgeError) return { id, ok: false, error: { type: e.type, errno: e.errno, message: e.message } };
  if (e instanceof PinError) return { id, ok: false, error: { type: "ValueError", errno: null, message: e.message } };
  return { id, ok: false, error: { type: "RuntimeError", errno: null, message: e instanceof Error ? e.message : String(e) } };
};
const idOf = (req: BridgeRequest) => (typeof req.id === "number" && Number.isInteger(req.id) ? req.id : null);

export function createBridge(board: SimBoard, lab: LabBoard, extra: Record<string, BridgeOp> = {}): Bridge {
  let b = board;
  let l = lab;
  const state = new Map<string, PinState>(); // by the board's pin id
  /** Echo pulses worked out when a Trig write ended (the write consumes the model's pulse), by the Echo's board pin. */
  const echoes = new Map<string, { us: number; at: number }>();
  const strips = new WeakMap<Device, Ws2812SpiDecoder>();
  const uarts = new Map<number, { tx: string | null; rx: string | null; baud: number }>();
  let nextUart = 0;

  const pinOf = (req: BridgeRequest): HeaderPin => headerPin(l, req.pin, req.numbering);
  const wired = (h: HeaderPin) => setupPinFor(b.setup.pins, h)?.boardPin ?? null;
  const drive = (h: HeaderPin, d: Drive) => {
    // An unwired pin writes nothing, as the scripted shells do; a Pico's on-board LED is kept by the
    // board under its own name (`onboardPin`), so the pin readout and the bench show it (R177).
    const bp = wired(h) ?? (h.gp !== undefined ? onboardPin(l.type, h.gp) : null);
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
    // A microcontroller's controller goes on the pins the code chose: the
    // devices answering are the ones whose SDA and SCL reach those pins.
    if (l.i2cControllers > 0 && req.sda !== undefined && req.sda !== null && req.scl !== undefined && req.scl !== null) {
      if (n < 0 || n >= l.i2cControllers) throw new BridgeError("ValueError", `I2C(${n}) doesn't exist`);
      const numbering = typeof req.numbering === "string" ? req.numbering : l.native;
      const sda = headerPin(l, req.sda, numbering);
      const scl = headerPin(l, req.scl, numbering);
      if (sda.id === scl.id) throw new BridgeError("ValueError", "SDA and SCL are the same pin");
      return { bus: n, controller: `I2C${n}`, sda: sda.id, scl: scl.id };
    }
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
    // One I2C write: a 128x64 OLED's whole frame is 1025 bytes (MicroPython's ssd1306 sends it in one).
    if (v.length > I2C_WRITE_MAX) throw new BridgeError("ValueError", `${what} is longer than ${I2C_WRITE_MAX} bytes`);
    return v.map((x: number) => x & 0xff);
  };

  const uartBytes = (v: unknown): number[] => {
    if (!Array.isArray(v) || v.some((x) => typeof x !== "number" || !Number.isInteger(x)))
      throw new BridgeError("ValueError", "bytes must be a list of whole numbers");
    if (v.length > UART_CHUNK) throw new BridgeError("ValueError", `bytes is longer than ${UART_CHUNK}`);
    return v.map((x: number) => x & 0xff);
  };
  const uartOf = (req: BridgeRequest) => {
    const u = typeof req.uart === "number" ? uarts.get(req.uart) : undefined;
    if (!u) throw new BridgeError("OSError", "[Errno 9] Bad file descriptor: the UART is not open", 9);
    return u;
  };
  /** A serial device at this line speed (a device at another speed hears only noise; the lab passes nothing). */
  const atBaud = (d: Device | null, baud: number) => (d?.serial && d.serial.baud === baud ? d.serial : null);
  const cameras = () => b.devices.filter((sd) => sd.device?.frame);

  const ops: Record<string, (req: BridgeRequest) => Record<string, unknown>> = {
    hello: () => ({
      board: l.type,
      family: l.family,
      language: b.language,
      pins: b.setup.pins.map((sp) => {
        const h = headerById(l, sp.boardPin);
        return {
          id: sp.boardPin,
          number: h?.physical ?? null,
          bcm: h?.bcm ?? null,
          ...(h?.gp !== undefined ? { gp: h.gp } : {}),
          ...(h?.gpio !== undefined ? { gpio: h.gpio } : {}),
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
      const was = state.get(h.id);
      if (req.mode === "out") {
        // Without `initial` an output keeps the level it had, or drives low,
        // as a Pi's pin does once its direction is set.
        const level: Level =
          req.initial === 1 || req.initial === true ? 1 : req.initial === 0 || req.initial === false ? 0 : was?.mode === "out" ? was.level : 0;
        state.set(h.id, { mode: "out", pull: null, level, pwm: null });
        drive(h, { kind: "level", level });
      } else {
        state.set(h.id, { mode: "in", pull, level: 0, pwm: null });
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
      const was = state.get(h.id);
      const before: Level = was?.mode === "out" && !was.pwm ? was.level : 0;
      state.set(h.id, { mode: "out", pull: null, level, pwm: null });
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
      echoes.set(sonar.echo, { us, at: b.now() });
      return { echo: { pin: echo.physical, bcm: echo.bcm, gp: echo.gp ?? null, gpio: echo.gpio ?? null, us } };
    },

    "gpio.read": (req) => {
      const h = pinOf(req);
      const s = state.get(h.id);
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
        state.set(h.id, { mode: "out", pull: null, level: 0, pwm: null });
        drive(h, { kind: "level", level: 0 });
        return {};
      }
      const hz = req.hz;
      const duty = req.duty;
      if (typeof hz !== "number" || !Number.isFinite(hz) || hz <= 0) throw new BridgeError("ValueError", "frequency must be greater than 0");
      if (typeof duty !== "number" || !Number.isFinite(duty) || duty < 0 || duty > 1)
        throw new BridgeError("ValueError", "duty must be from 0 to 1");
      const d: Drive = { kind: "pwm", freqHz: hz, duty };
      state.set(h.id, { mode: "out", pull: null, level: 0, pwm: d });
      drive(h, d);
      return {};
    },

    "adc.read": (req) => {
      const h = pinOf(req);
      if (!h.analog) throw new BridgeError("ValueError", "Pin doesn't have ADC capabilities");
      const bp = wired(h);
      // Nothing wired: an open ADC input reads 0 here (a real one floats).
      return { volts: bp ? b.readAnalog(bp) : 0 };
    },

    "gpio.pulse": (req) => {
      const h = pinOf(req);
      if (req.level !== 0 && req.level !== 1 && req.level !== true && req.level !== false)
        throw new BridgeError("ValueError", "The level is 0 or 1");
      const timeout = req.timeoutUs === undefined || req.timeoutUs === null ? 1_000_000 : req.timeoutUs;
      if (typeof timeout !== "number" || !Number.isFinite(timeout) || timeout < 0)
        throw new BridgeError("ValueError", "timeoutUs is a number of microseconds");
      const bp = wired(h);
      // The models emit high pulses only (an HC-SR04's Echo): a low pulse times out.
      if (!bp || !(req.level === 1 || req.level === true)) return { us: 0 };
      let us: number;
      const held = echoes.get(bp);
      echoes.delete(bp);
      if (held && b.now() - held.at <= ECHO_HOLD_MS) us = held.us;
      else us = b.pulseIn(bp);
      return { us: us > timeout ? 0 : us };
    },

    "uart.open": (req) => {
      const baud = req.baud;
      if (typeof baud !== "number" || !Number.isInteger(baud) || baud <= 0) throw new BridgeError("ValueError", "baud is a whole number above 0");
      const numbering = typeof req.numbering === "string" ? req.numbering : l.native;
      const pinOrNull = (v: unknown) => (v === null || v === undefined ? null : headerPin(l, v, numbering).id);
      const tx = pinOrNull(req.tx);
      const rx = pinOrNull(req.rx);
      if (uarts.size >= MAX_UARTS) throw new BridgeError("OSError", "[Errno 24] Too many open files: close a UART first", 24);
      const uart = ++nextUart;
      uarts.set(uart, { tx, rx, baud });
      return { uart };
    },

    "uart.write": (req) => {
      const u = uartOf(req);
      const bytes = uartBytes(req.bytes);
      // Nothing wired to TX, or a device at another speed: the bytes go nowhere, as on a line.
      const s = u.tx ? atBaud(b.serialFrom(u.tx), u.baud) : null;
      if (s && bytes.length) s.receive(bytes, b.now());
      return {};
    },

    "uart.read": (req) => {
      const u = uartOf(req);
      const max = req.max;
      if (typeof max !== "number" || !Number.isInteger(max) || max < 0) throw new BridgeError("ValueError", "max is a whole number");
      const s = u.rx ? atBaud(b.serialInto(u.rx), u.baud) : null;
      const bytes = s && max > 0 ? s.transmit(Math.min(max, UART_CHUNK), b.now()) : [];
      return { bytes: bytes.slice(0, max).map((x) => x & 0xff) };
    },

    "uart.close": (req) => {
      if (typeof req.uart === "number") uarts.delete(req.uart);
      return {};
    },

    "camera.list": () => ({
      cameras: cameras().map((sd, camera) => {
        const f = sd.device!.frame!(b.now());
        return {
          camera,
          partId: sd.part.id,
          name: sd.part.name || sd.def.name,
          model: cameraModel(sd.def),
          width: f.width,
          height: f.height,
          fps: sd.def.camera?.fps.value ?? null,
          depth: f.distanceCm !== null,
        };
      }),
    }),

    "camera.frame": (req) => {
      const n = req.camera;
      const sd = typeof n === "number" && Number.isInteger(n) ? cameras()[n] : undefined;
      if (!sd) throw new BridgeError("OSError", `[Errno 19] No such device: camera ${String(n)}`, 19);
      const f = sd.device!.frame!(b.now());
      return { width: f.width, height: f.height, light: f.light, distanceCm: f.distanceCm, counter: f.counter };
    },

    "power.list": () => {
      const rails: Record<string, unknown>[] = [];
      for (const sd of b.devices) {
        const v = sd.device?.visual(b.now());
        if (v?.kind === "power") rails.push({
            partId: sd.part.id,
            name: sd.part.name || sd.def.name,
            volts: v.volts,
            amps: v.amps,
            charge: v.charge,
            // The rail on one of the board's own supply pins (VIN, 5V), not one behind a regulator or on a motor driver.
            board: l.powerFeeds.includes(sd.part.id),
          });
      }
      return { rails };
    },

    /**
     * The board's SPI port (R209): `bytes` clocked out on MOSI by SCK, in mode 0, MSB first, reach the simulated
     * devices whose SCK and MOSI are wired to those two pins, each taking them while its own CS is low (the code
     * drives CS, and a screen's DC, as GPIO). What a device that answers clocks back (the Arducam's ArduChip) comes
     * back, one byte for each sent; a screen, or nothing wired, gives zeros (a request that carries `hz`, the port's clock rate, also
     * reaches a WS2812B strip whose DIN is on the MOSI pin: its bit stream is read by timing, `ws2812Spi.ts`), as a MISO line pulled low would. With
     * `read: false` nothing comes back. The same as the browser's real MicroPython bridge (`spi_write`, `spi_transfer`).
     * A reply with bytes also says `quiet` when no device answered: none will until a pin changes, so a port may then
     * give its code zeros for later bytes at once and send them as a write (R210). Such a write carries `quiet: true`,
     * and if a device answered it after all (the design was changed in between), the reply is an error that says so.
     */
    "spi.transfer": (req) => {
      const numbering = typeof req.numbering === "string" ? req.numbering : l.native;
      const sck = headerPin(l, req.sck, numbering);
      const mosi = headerPin(l, req.mosi, numbering);
      if (sck.id === mosi.id) throw new BridgeError("ValueError", "SCK and MOSI are the same pin");
      const v = req.bytes;
      if (!Array.isArray(v) || v.some((x) => typeof x !== "number" || !Number.isInteger(x)))
        throw new BridgeError("ValueError", "bytes must be a list of whole numbers");
      if (v.length > SPI_CHUNK) throw new BridgeError("ValueError", `bytes is longer than ${SPI_CHUNK}`);
      const data = Uint8Array.from(v as number[], (x) => x & 0xff);
      const sckBp = wired(sck);
      const mosiBp = wired(mosi);
      const targets = sckBp && mosiBp ? b.spiOn(sckBp, mosiBp) : [];
      const { bytes: back, answered } = spiBusExchange(targets, data, b.now());
      // A WS2812B strip has only DIN: with the port's clock rate (`hz`), the bytes on MOSI are read by timing (R209).
      const hz = typeof req.hz === "number" ? req.hz : 0;
      const strip = hz > 0 ? stripOn(b, mosiBp) : null;
      if (strip) {
        let dec = strips.get(strip);
        if (!dec) strips.set(strip, (dec = new Ws2812SpiDecoder((c) => strip.setPixels?.(c))));
        dec.pause(hz); // the time since the last write is a reset on the line
        dec.feed(data, hz);
      }
      if (req.quiet === true && answered)
        throw new BridgeError(
          "RuntimeError",
          "an SPI device answered bytes the code had already read as 0 (the design changed during the transfer): run the program again",
        );
      if (req.read === false) return {};
      return { bytes: back, quiet: !answered };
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

  const handle = (req: BridgeRequest): BridgeReply => {
    const id = idOf(req);
    try {
      const op = typeof req.op === "string" && Object.hasOwn(ops, req.op) ? ops[req.op] : null;
      if (!op) throw new BridgeError("RuntimeError", `Vizio Lab's bridge has no operation ${JSON.stringify(req.op)}`);
      return { id, ok: true, ...op(req) };
    } catch (e) {
      return errorReply(id, e);
    }
  };

  return {
    handle,
    serve(req, client) {
      const name = typeof req.op === "string" ? req.op : "";
      if (!Object.hasOwn(extra, name) || Object.hasOwn(ops, name)) return handle(req);
      const id = idOf(req);
      try {
        const out = extra[name](req, client);
        if (out instanceof Promise)
          return out.then(
            (fields): BridgeReply => ({ id, ok: true, ...fields }),
            (e: unknown) => errorReply(id, e),
          );
        return { id, ok: true, ...out };
      } catch (e) {
        return errorReply(id, e);
      }
    },
    setBoard(board2, lab2) {
      b = board2;
      l = lab2;
      echoes.clear();
      // Drive the outputs the code holds onto the new board. A pin that no
      // longer exists is forgotten: it reads 0 and drives nothing.
      for (const [id, s] of [...state]) {
        const h = l.pins.find((p) => p.id === id);
        if (!h) {
          state.delete(id);
          continue;
        }
        if (s.mode === "out") drive(h, s.pwm ?? { kind: "level", level: s.level });
      }
    },
  };
}

/** The most a client may send without a newline: a request is a few hundred bytes (a UART write a few kB). */
const LINE_CAP = 64 * 1024;

export type BridgeServer = { close(): Promise<void> };

type Served = Pick<Bridge, "handle"> & Partial<Pick<Bridge, "serve">>;

/**
 * One connection: lines in, a reply per line out, in order (a request that
 * answers later holds back the replies after it), plus whatever an op pushes.
 */
function connection(sock: Socket, bridge: Served, log: (msg: string) => void) {
  sock.setEncoding("utf8");
  let buf = "";
  let queue: Promise<void> = Promise.resolve();
  let open = true;
  const closers: (() => void)[] = [];
  const write = (obj: unknown) => {
    if (open && !sock.destroyed) sock.write(`${JSON.stringify(obj)}\n`);
  };
  const client: BridgeClient = {
    push: (line) => write(line),
    onClose: (cb) => void (open ? closers.push(cb) : cb()),
  };
  const answer = async (line: string) => {
    let reply: BridgeReply;
    try {
      const req = JSON.parse(line) as unknown;
      reply =
        req && typeof req === "object" && !Array.isArray(req)
          ? await (bridge.serve ? bridge.serve(req as BridgeRequest, client) : bridge.handle(req as BridgeRequest))
          : { id: null, ok: false, error: { type: "RuntimeError", errno: null, message: "A request is a JSON object" } };
    } catch {
      reply = { id: null, ok: false, error: { type: "RuntimeError", errno: null, message: "A request is one line of JSON" } };
    }
    write(reply);
  };
  sock.on("data", (chunk: string) => {
    buf += chunk;
    let nl: number;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      queue = queue.then(() => answer(line));
    }
    if (buf.length > LINE_CAP) {
      log("bridge: a client sent an over-long line; closing it");
      sock.destroy();
    }
  });
  sock.on("error", () => sock.destroy());
  sock.on("close", () => {
    open = false;
    for (const cb of closers.splice(0)) {
      try {
        cb();
      } catch {
        // a closer that fails doesn't stop the others
      }
    }
  });
}

function listen(server: Server, at: string | { host: string; port: number }): Promise<void> {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    const done = () => {
      server.off("error", reject);
      resolve();
    };
    if (typeof at === "string") server.listen(at, done);
    else server.listen(at.port, at.host, done);
  });
}

const closer = (server: Server, sockets: Set<Socket>, after: () => void = () => {}) => () =>
  new Promise<void>((done) => {
    for (const s of sockets) s.destroy();
    server.close(() => {
      after();
      done();
    });
  });

function makeServer(bridge: Served, log: (msg: string) => void) {
  const sockets = new Set<Socket>();
  const server: Server = createServer((sock) => {
    sockets.add(sock);
    sock.on("close", () => sockets.delete(sock));
    connection(sock, bridge, log);
  });
  return { server, sockets };
}

/**
 * Serve a bridge on a Unix socket. The socket file is made world-writable:
 * the companion runs as root and the shell as the board's user, and the
 * socket lives inside the container only.
 */
export async function serveBridge(path: string, bridge: Served, log: (msg: string) => void = () => {}): Promise<BridgeServer> {
  const { server, sockets } = makeServer(bridge, log);
  mkdirSync(dirname(path), { recursive: true, mode: 0o755 });
  rmSync(path, { force: true });
  await listen(server, path);
  try {
    chmodSync(path, 0o666);
  } catch (e) {
    log(`bridge: could not open ${path} to every user: ${e instanceof Error ? e.message : String(e)}`);
  }
  return { close: closer(server, sockets, () => rmSync(path, { force: true })) };
}

/**
 * Serve a bridge on TCP, 127.0.0.1 and a free port by default: for
 * MicroPython's unix port, whose `socket` has no AF_UNIX. Inside the
 * container only; the port is never published.
 */
export async function serveBridgeTcp(
  bridge: Served,
  log: (msg: string) => void = () => {},
  at: { host: string; port: number } = { host: "127.0.0.1", port: 0 },
): Promise<BridgeServer & { address: string }> {
  const { server, sockets } = makeServer(bridge, log);
  await listen(server, at);
  const a = server.address() as AddressInfo;
  return { address: `${a.address}:${a.port}`, close: closer(server, sockets) };
}

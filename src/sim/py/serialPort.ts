// Two-way serial from a Python console: a port on a board's TX and RX pins
// talks to the serial device wired there (the bus servo adapter, the HC-05)
// through `SimBoard.serialFrom` / `serialInto`. A port speaks at one baud;
// the device hears it only when that is the baud the device listens at now
// (so a wrong baud reads nothing, as on hardware: bytes sent or pending at the
// wrong baud are garbage and are dropped, not held for later). The one-way LD19 is not a
// serial device here: its records stay with `lidar_points()`.

import { pinNumber, uartPort } from "../../export/pinSetupModel";
import { getPart } from "../../parts/catalog";
import { defaultSettings, resolvePins } from "../../parts/types";
import type { Device, SimBoard, SimDevice } from "../types";
import { NONE, PyError, asByteList, asInt, bool, bytes, cls, instance, int, module, parseArgs, type PyValue } from "./eval";

export type SerialPort = {
  write(data: number[]): void;
  /** Up to `max` bytes the device has sent since the last call. */
  pull(max: number): number[];
};

/** A port on the board pins `tx` and `rx` (either may be null) at `baud`. */
export function openPort(board: SimBoard, tx: string | null, rx: string | null, baud: () => number): SerialPort {
  return {
    write(data) {
      const dev = tx ? board.serialFrom(tx) : null;
      if (dev?.serial && dev.serial.baud === baud()) dev.serial.receive(data, board.now());
    },
    pull(max) {
      const dev = rx ? board.serialInto(rx) : null;
      if (!dev?.serial) return [];
      const got = dev.serial.transmit(max, board.now()); // always drained, so nothing waits for a later fix
      return dev.serial.baud === baud() ? got : [];
    },
  };
}

export type SerialLink = { sd: SimDevice; dev: Device; tx: string | null; rx: string };

/**
 * The board pins a wired serial device sits on: the board's TX feeds `tx`, `rx`
 * feeds the board's RX. A device that only sends (the GPS, with no receiving pin)
 * needs just `rx`; its `tx` is null.
 */
export function linkOf(sd: SimDevice): SerialLink | null {
  const dev = sd.device;
  const s = dev?.serial;
  if (!dev || !s) return null;
  const tx = s.rxPin ? sd.pins.find((p) => p.devicePin === s.rxPin)?.boardPin.boardPin : undefined;
  const rx = sd.pins.find((p) => p.devicePin === s.txPin)?.boardPin.boardPin;
  return rx && (tx || !s.rxPin) ? { sd, dev, tx: tx ?? null, rx } : null;
}

/** The wired serial devices (simulated ones with both lines on the board), in design order. */
export function serialLinks(board: SimBoard): SerialLink[] {
  return board.devices.flatMap((sd) => {
    const l = linkOf(sd);
    return l ? [l] : [];
  });
}

/** A receive buffer over a port, so `readline` and `any` can look ahead. */
export class Rx {
  private buf: number[] = [];
  constructor(private readonly port: SerialPort) {}
  private fill() {
    this.buf.push(...this.port.pull(4096));
  }
  available(): number {
    this.fill();
    return this.buf.length;
  }
  take(max: number): number[] {
    this.fill();
    return this.buf.splice(0, max);
  }
  /** Up to and including the next "\n"; with no newline yet, everything when `partial`, else nothing. */
  line(partial: boolean): number[] {
    this.fill();
    const i = this.buf.indexOf(10);
    if (i >= 0) return this.buf.splice(0, i + 1);
    return partial ? this.buf.splice(0) : [];
  }
  clear() {
    this.fill();
    this.buf = [];
  }
}

const maxOf = (v: PyValue | undefined, name: string) => (v === undefined || v.k === "none" ? 4096 : Math.max(0, asInt(v, name)));
/** Bytes to send; a str is refused (pyserial) unless `allowStr` (MicroPython's UART.write encodes it as UTF-8). */
const data = (v: PyValue | undefined, name: string, allowStr = false): number[] => {
  if (v && v.k === "str") {
    if (!allowStr) throw new PyError("TypeError", `${name}: a bytes-like object is required, not 'str'`);
    return Array.from(new TextEncoder().encode(v.v));
  }
  return asByteList(v, name);
};

/**
 * MicroPython's `machine.UART(id, baudrate, tx=, rx=)`; `pinOf` turns a Pin
 * object into its board pin (null when nothing is wired there) and `gpPin` a
 * GP number into one. Default pins follow the rp2 quick reference: UART(0)
 * GP0/GP1, UART(1) GP4/GP5.
 */
export function uartClass(
  board: SimBoard,
  pinOf: (v: PyValue, what: string) => string | null,
  gpPin: (n: number) => string | null,
): PyValue {
  return cls("UART", (args, kw) => {
    const [idv, baudv, , , , txv, rxv] = parseArgs("UART", args, kw, ["id", "baudrate", "bits", "parity", "stop", "tx", "rx"], 1);
    const id = asInt(idv, "id");
    if (id !== 0 && id !== 1) throw new PyError("ValueError", `UART(${id}) doesn't exist`);
    let baud = baudv && baudv.k !== "none" ? asInt(baudv, "baudrate") : 9600;
    const tx = txv && txv.k !== "none" ? pinOf(txv, "UART") : gpPin(id === 0 ? 0 : 4);
    const rx = rxv && rxv.k !== "none" ? pinOf(rxv, "UART") : gpPin(id === 0 ? 1 : 5);
    const port = openPort(board, tx, rx, () => baud); // the baud is read at each call, so init(baudrate=) takes effect
    const rxb = new Rx(port);
    return instance("UART", {
      init: (a, k) => {
        const [b] = parseArgs("init", a, k, ["baudrate"]);
        if (b && b.k !== "none") baud = asInt(b, "baudrate");
        return NONE;
      },
      deinit: () => NONE,
      write: (a) => {
        const d = data(a[0], "write", true);
        port.write(d);
        return int(d.length);
      },
      read: (a) => {
        const d = rxb.take(maxOf(a[0], "read"));
        return d.length ? bytes(d) : NONE; // MicroPython answers None when nothing is waiting
      },
      readline: () => {
        const d = rxb.line(false);
        return d.length ? bytes(d) : NONE;
      },
      any: () => int(rxb.available()),
      flush: () => NONE,
    });
  });
}

/** The device name of the serial port a board pin belongs to, where the board has several (`uartPort`). */
function portDevice(board: SimBoard, boardPin: string): string | null {
  const type = board.board.type;
  const def = getPart(type);
  const pin = def ? resolvePins(def, { ...defaultSettings(def), ...board.board.settings }).find((p) => p.id === boardPin) : undefined;
  const number = pin ? pinNumber(type, pin) : null;
  return number ? (uartPort(type, number)?.device ?? null) : null;
}

/**
 * pyserial's `serial` module for the Linux boards: `serial.Serial(port, baudrate)`.
 * Where the header has one UART, the port is the wired serial device listening
 * at that baud (or, when none does, the first one: a port that hears nothing).
 * It never waits: `read` returns what is there.
 */
export function pyserialModule(board: SimBoard): PyValue {
  const Serial = cls("Serial", (args, kw) => {
    const [portv, baudv] = parseArgs("Serial", args, kw, ["port", "baudrate", "bytesize", "parity", "stopbits", "timeout"]);
    const baud = baudv && baudv.k !== "none" ? asInt(baudv, "baudrate") : 9600;
    const all = serialLinks(board);
    // A board with several serial ports (the Pi 5, R163): a port named by its
    // device (/dev/ttyAMA2) is the devices wired to that port's pins. Any
    // other name, or a board with one port, is every wired serial device.
    const name = portv && portv.k === "str" ? portv.v : "";
    const named = all.filter((l) => portDevice(board, l.rx) === name || (l.tx !== null && portDevice(board, l.tx) === name));
    const links = named.length ? named : all;
    const pick = links.find((l) => l.dev.serial!.baud === baud) ?? links[0];
    const port = openPort(board, pick?.tx ?? null, pick?.rx ?? null, () => baud);
    const rxb = new Rx(port);
    let open = true;
    return instance(
      "Serial",
      {
        write: (a) => {
          const d = data(a[0], "write");
          port.write(d);
          return int(d.length);
        },
        read: (a) => bytes(rxb.take(a.length ? maxOf(a[0], "read") : 1)),
        readline: () => bytes(rxb.line(true)),
        reset_input_buffer: () => (rxb.clear(), NONE),
        flush: () => NONE,
        close: () => ((open = false), NONE),
      },
      {
        in_waiting: { get: () => int(rxb.available()) },
        is_open: { get: () => bool(open) },
      },
    );
  });
  return module("serial", { Serial });
}

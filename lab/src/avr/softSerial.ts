// Serial devices (the HC-05, the bus servo adapter) on the AVR's pins, as
// bits on the cycle clock. `SoftwareSerial` bit-bangs a pin pair: the sketch
// toggles its TX pin with cycle-counted delays and samples its RX pin from a
// pin-change interrupt. Here both directions are 8N1 waveforms at the
// device's baud:
//
//   decode (sketch → device)  the TX pin's edges, stamped with the cycle the
//       port write happened on, become bytes: a falling edge while the line
//       idles starts a frame, each bit is the level at its centre (cycles per
//       bit = 16 MHz / baud), LSB first, and a stop bit that isn't high drops
//       the frame (a framing error, as a UART would).
//   encode (device → sketch)  the device's bytes become level changes on the
//       RX pin: start bit low, 8 data bits LSB first, stop bit high, back to
//       back, each scheduled with `cpu.addClockEvent` at an absolute cycle so
//       rounding never drifts. Between bytes the line idles high (the
//       device's TX holds it there).
//
// `SoftwareSerial` on a 16 MHz Uno or Nano tops out at 115 200 baud (its
// delay table in SoftwareSerial.cpp stops there); a faster device (the bus
// servo adapter's 1 000 000) is not decoded or encoded, and the runner says
// so once. D0/D1 are USART0's and go through ./uart.ts instead.

import type { Level } from "../../../src/sim/types";

/** The fastest baud `SoftwareSerial` keeps up with at 16 MHz (its table's last entry). */
export const SOFT_SERIAL_MAX_BAUD = 115_200;

/**
 * Two UARTs whose bauds differ by at most this share still understand each
 * other (8N1: the last sample drifts under half a bit); Arduino's own
 * `Serial.begin(115200)` lands 2.1 % fast on a 16 MHz board and works.
 */
export const BAUD_TOLERANCE = 0.03;

export const sameBaud = (a: number, b: number) =>
  b > 0 && Math.abs(a - b) <= b * BAUD_TOLERANCE;

/** Bits in an 8N1 character. */
const FRAME_BITS = 10;

type Frame = {
  start: number;
  cpb: number;
  /** Edges after the start edge, in order. */
  edges: [number, Level][];
};

/** 8N1 bytes from a pin's edges. Edges must come in cycle order. */
export class SerialDecoder {
  private line: Level = 1;
  private frame: Frame | null = null;
  private out: number[] = [];
  /** Frames dropped for a stop bit that wasn't high (or a start bit that didn't hold). */
  errors = 0;

  constructor(private readonly hz: number) {}

  /** The pin went to `level` at `cycle`; `baud` is the device's now (read when a frame starts). */
  edge(level: Level, cycle: number, baud: number): void {
    this.advance(cycle);
    if (level === this.line) return;
    this.line = level;
    if (this.frame) this.frame.edges.push([cycle, level]);
    else if (level === 0 && baud > 0)
      this.frame = { start: cycle, cpb: this.hz / baud, edges: [] };
  }

  /** Time has reached `cycle`: finish every frame whose stop bit was sampled before it. */
  advance(cycle: number): void {
    for (;;) {
      const f = this.frame;
      if (!f || f.start + (FRAME_BITS - 0.5) * f.cpb >= cycle) return;
      this.frame = null;
      const at = (t: number): Level => {
        let v: Level = 0; // the start edge
        for (const [c, l] of f.edges) {
          if (c > t) break;
          v = l;
        }
        return v;
      };
      const sample = (bit: number) => at(f.start + (bit + 0.5) * f.cpb);
      let byte = 0;
      for (let i = 0; i < 8; i++) byte |= sample(1 + i) << i;
      const stopAt = f.start + (FRAME_BITS - 0.5) * f.cpb;
      if (sample(0) === 0 && sample(FRAME_BITS - 1) === 1) this.out.push(byte);
      else this.errors++;
      // Edges past the stop sample belong to what comes next (the next start bit).
      this.line = at(stopAt);
      const rest = f.edges.filter(([c]) => c > stopAt);
      for (const [c, l] of rest) {
        if (l === this.line) continue;
        this.line = l;
        if (this.frame) this.frame.edges.push([c, l]);
        else if (l === 0) this.frame = { start: c, cpb: f.cpb, edges: [] };
      }
    }
  }

  /** The bytes decoded since the last call. */
  take(): number[] {
    const o = this.out;
    this.out = [];
    return o;
  }

  /** A frame is being received. */
  get busy(): boolean {
    return this.frame !== null;
  }
}

/** The clock an encoder schedules on: avr8js's CPU. */
export type Clock = {
  readonly cycles: number;
  addClockEvent(callback: () => void, cycles: number): unknown;
};

/** 8N1 level changes for a pin, from bytes. */
export class SerialEncoder {
  /** The line's level now. */
  level: Level = 1;
  private bits: { level: Level; cpb: number }[] = [];
  private bytes = 0;
  /** The cycle the current bit started on, fractional (absolute targets: no drift). */
  private t = 0;
  private running = false;
  private dead = false;

  constructor(
    private readonly clock: Clock,
    private readonly hz: number,
    /** Called when the level changes, at the cycle it changes on. */
    private readonly onLevel: (level: Level) => void,
  ) {}

  /** Bytes queued and not yet fully sent. */
  get queued(): number {
    return this.bytes;
  }

  /** Queue bytes at `baud`, sent back to back after what is already queued. */
  send(bytes: number[], baud: number): void {
    if (this.dead || !bytes.length || !(baud > 0)) return;
    const cpb = this.hz / baud;
    for (const b of bytes) {
      this.bits.push({ level: 0, cpb });
      for (let i = 0; i < 8; i++)
        this.bits.push({ level: ((b >> i) & 1) as Level, cpb });
      this.bits.push({ level: 1, cpb });
      this.bytes++;
    }
    if (!this.running) {
      this.running = true;
      this.t = this.clock.cycles;
      this.step();
    }
  }

  /** Stop for good (the CPU it scheduled on is gone, or the pin lost its device). */
  stop(): void {
    this.dead = true;
    this.bits = [];
    this.bytes = 0;
    this.running = false;
  }

  /** Bytes that fit in `cycles` at `baud` beyond what is queued: how many to ask the device for. */
  room(cycles: number, baud: number): number {
    const perChar = (FRAME_BITS * this.hz) / baud;
    return Math.max(0, Math.ceil(cycles / perChar) + 1 - this.bytes);
  }

  private step = () => {
    if (this.dead) return;
    const bit = this.bits.shift();
    if (!bit) {
      this.running = false;
      return;
    }
    if (bit.level !== this.level) {
      this.level = bit.level;
      this.onLevel(bit.level);
    }
    if (this.bits.length % 10 === 0) this.bytes--; // the stop bit of a byte began
    this.t += bit.cpb;
    const due = Math.round(this.t) - this.clock.cycles;
    this.clock.addClockEvent(this.step, Math.max(1, due));
  };
}

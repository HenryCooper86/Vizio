// @vitest-environment node
// Serial devices on the AVR: SoftwareSerial as bits on the cycle clock
// (./softSerial.ts) and a device sharing USART0 on D0/D1, driven by
// hand-assembled programs (./asm.ts) that bit-bang 8N1 with cycle-exact
// delays, as SoftwareSerial's tuned loops do. Register addresses are the
// ATmega328P datasheet's (§36, Register Summary).

import { CPU, avrInstruction } from "avr8js";
import { describe, expect, it, vi } from "vitest";
import { runChecks } from "../../../src/checks";
import { simModel } from "../../../src/sim/model";
import type { Device, Level } from "../../../src/sim/types";
import { boardOf, unoBluetooth, unoServoBus } from "../fixtures";
import { Asm } from "./asm";
import { CPU_HZ, SLICE_CYCLES, createAvrRunner } from "./runner";
import {
  SOFT_SERIAL_MAX_BAUD,
  SerialDecoder,
  SerialEncoder,
} from "./softSerial";
import type { AvrOut } from "./protocol";
import { createAvrHandler } from "./worker";

// I/O addresses.
const DDRB = 0x04;
const PORTB = 0x05;
const PIND = 0x09;
const DDRD = 0x0a;
const PORTD = 0x0b;
// Data addresses.
const UCSR0A = 0xc0;
const UCSR0B = 0xc1;
const UBRR0L = 0xc4;
const UDR0 = 0xc6;
/** Where the receiver keeps its samples (SRAM). */
const SAMPLES = 0x200;

const bytesOf = (s: string) => Array.from(s, (c) => c.charCodeAt(0));

/** Exactly `n` cycles: a 16-bit countdown (4k + 1 cycles with its two LDIs) and NOPs. Uses r24:r25. */
function delay(a: Asm, n: number): Asm {
  if (!Number.isInteger(n) || n < 0) throw new Error(`delay ${n}`);
  if (n >= 5) {
    const k = Math.floor((n - 1) / 4);
    a.ldi(24, k & 0xff).ldi(25, k >> 8);
    const l = a.fresh();
    a.label(l).sbiw(24, 1).brne(l);
    n -= 4 * k + 1;
  }
  for (; n > 0; n--) a.nop();
  return a;
}

/**
 * Bit-bang `bytes` as 8N1 on PORTD `bit` at `baud` (× `stretch`: 1.02 is a
 * sender 2 % slow): each edge's SBI/CBI starts on the cycle the ideal
 * waveform puts it, rounded. The pin idles high first, PORT before DDR as
 * SoftwareSerial's setTX does.
 */
function bitBang(
  a: Asm,
  bit: number,
  bytes: number[],
  baud: number,
  stretch = 1,
  port: "B" | "D" = "D",
): Asm {
  const [PORT, DDR] = port === "D" ? [PORTD, DDRD] : [PORTB, DDRB];
  a.sbi(PORT, bit).sbi(DDR, bit);
  delay(a, 2000);
  const cpb = (CPU_HZ / baud) * stretch;
  let now = 0;
  let k = 0;
  for (const byte of bytes) {
    const levels = [
      0,
      ...Array.from({ length: 8 }, (_, i) => (byte >> i) & 1),
      1,
    ];
    for (const level of levels) {
      const t = Math.round(k * cpb);
      delay(a, t - now);
      if (level) a.sbi(PORT, bit);
      else a.cbi(PORT, bit);
      now = t + 2;
      k++;
    }
  }
  return delay(a, Math.round(k * cpb) - now);
}

/**
 * Receive `count` bytes on PIND `bit` at `baud` as a UART does: wait for the
 * start bit's fall, then read PIND at each data bit's centre into SRAM
 * (SAMPLES + 8 × byte + bit); the test takes the pin's bit from each sample.
 */
function receive(a: Asm, bit: number, count: number, baud: number): Asm {
  const cpb = CPU_HZ / baud;
  for (let j = 0; j < count; j++) {
    // SBIC + RJMP: 3 cycles a pass; the fall is seen 0–2 cycles late (assume 1), and the code after starts 2 cycles on.
    const w = a.fresh();
    a.label(w).sbic(PIND, bit).rjmp(w);
    let now = 2;
    for (let i = 0; i < 8; i++) {
      const t = Math.round(-1 + (1.5 + i) * cpb);
      delay(a, t - now);
      a.in(17, PIND).sts(SAMPLES + 8 * j + i, 17);
      now = t + 3;
    }
    delay(a, Math.round(-1 + 9.5 * cpb) - now); // into the stop bit
  }
  return a;
}

const received = (data: Uint8Array, bit: number, count: number) =>
  Array.from({ length: count }, (_, j) => {
    let b = 0;
    for (let i = 0; i < 8; i++)
      b |= ((data[SAMPLES + 8 * j + i] >> bit) & 1) << i;
    return b;
  });

function setup(design = unoBluetooth(), warnings = true) {
  const part = boardOf(design, "arduino-uno-r3");
  const sim = simModel(design, warnings ? runChecks(design) : [], part.id);
  const serial: number[] = [];
  const notes: string[] = [];
  const runner = createAvrRunner({
    board: sim,
    variant: "uno",
    onSerial: (b) => serial.push(...b),
    onNote: (t) => notes.push(t),
  });
  const device = (type: string) =>
    sim.devices.find((sd) => sd.device?.type === type)!.device!;
  return { sim, runner, serial, notes, device };
}

const phone = (bt: Device) =>
  bt.visual(0) as { toPhone: string; fromPhone: string };

describe("SerialDecoder", () => {
  const hz = CPU_HZ;
  /** The edges of `bytes` sent back to back from `start`, at `baud` × `stretch`. */
  const edges = (bytes: number[], baud: number, start: number, stretch = 1) => {
    const cpb = (hz / baud) * stretch;
    const out: [number, Level][] = [];
    let line: Level = 1;
    let k = 0;
    for (const byte of bytes)
      for (const level of [
        0,
        ...Array.from({ length: 8 }, (_, i) => (byte >> i) & 1),
        1,
      ] as Level[]) {
        if (level !== line) out.push([Math.round(start + k * cpb), level]);
        line = level;
        k++;
      }
    return { edges: out, end: Math.round(start + k * cpb) };
  };

  it("decodes back-to-back frames, LSB first, from the edges' cycles", () => {
    const d = new SerialDecoder(hz);
    const { edges: e, end } = edges([0x41, 0x00, 0xff, 0x55, 0x0a], 9600, 1000);
    for (const [c, l] of e) d.edge(l, c, 9600);
    d.advance(end);
    expect(d.take()).toEqual([0x41, 0x00, 0xff, 0x55, 0x0a]);
    expect(d.errors).toBe(0);
  });

  it("holds a frame until its stop bit has been sampled", () => {
    const d = new SerialDecoder(hz);
    const { edges: e } = edges([0x41], 9600, 0);
    for (const [c, l] of e) d.edge(l, c, 9600);
    d.advance(Math.floor(9.5 * (hz / 9600)) - 1);
    expect(d.take()).toEqual([]);
    d.advance(Math.ceil(9.5 * (hz / 9600)) + 1);
    expect(d.take()).toEqual([0x41]);
  });

  it("keeps up with a sender 2 % off, and drops a frame whose stop bit is low", () => {
    for (const stretch of [0.98, 1.02]) {
      const d = new SerialDecoder(hz);
      const { edges: e, end } = edges(bytesOf("Hello"), 9600, 0, stretch);
      for (const [c, l] of e) d.edge(l, c, 9600);
      d.advance(end + 10_000);
      expect(d.take()).toEqual(bytesOf("Hello"));
    }
    // A break: the line held low for longer than a frame.
    const d = new SerialDecoder(hz);
    d.edge(0, 0, 9600);
    d.edge(1, 20 * (hz / 9600), 9600);
    d.advance(40 * (hz / 9600));
    expect(d.take()).toEqual([]);
    expect(d.errors).toBe(1);
  });
});

describe("SerialEncoder", () => {
  it("puts each bit on the line within a cycle or two of its ideal cycle, on the AVR's clock", () => {
    // A spinning program (RJMP: 2 cycles): clock events fire after the instruction that crosses them.
    const cpu = new CPU(new Asm().halt().words16(), 2048);
    const seen: [number, Level][] = [];
    const e = new SerialEncoder(cpu, CPU_HZ, (l) => seen.push([cpu.cycles, l]));
    const t0 = cpu.cycles;
    e.send([0x55, 0xa3], 9600);
    expect(e.queued).toBe(2);
    while (cpu.cycles < t0 + 25 * (CPU_HZ / 9600)) {
      avrInstruction(cpu);
      cpu.tick();
    }
    expect(e.queued).toBe(0);
    expect(e.level).toBe(1);
    // The ideal edges: 0x55 then 0xA3, 8N1, from t0.
    const cpb = CPU_HZ / 9600;
    const ideal: [number, Level][] = [];
    let line: Level = 1;
    let k = 0;
    for (const byte of [0x55, 0xa3])
      for (const level of [
        0,
        ...Array.from({ length: 8 }, (_, i) => (byte >> i) & 1),
        1,
      ] as Level[]) {
        if (level !== line) ideal.push([t0 + k * cpb, level]);
        line = level;
        k++;
      }
    expect(seen.map(([, l]) => l)).toEqual(ideal.map(([, l]) => l));
    const off = seen.map(([c], i) => c - ideal[i][0]);
    expect(Math.max(...off.map(Math.abs))).toBeLessThanOrEqual(2);
  });
});

describe("SoftwareSerial on an Uno (D2 RX, D3 TX)", () => {
  it('a bit-banged "AT\\r\\n" at 9600 reaches the HC-05 in data mode: the phone sees the line', () => {
    const { runner, device } = setup();
    const bt = device("hc05-bluetooth");
    bt.setScene("paired", true);
    const a = bitBang(new Asm(), 3, bytesOf("AT\r\n"), 9600).halt();
    runner.load(a.hex());
    runner.stepCycles(SLICE_CYCLES);
    expect(phone(bt).toPhone).toBe("AT");
  });

  it("a sender 2 % slow is still understood; nothing reaches the module unpaired", () => {
    const { runner, device } = setup();
    const bt = device("hc05-bluetooth");
    bt.setScene("paired", true);
    runner.load(
      bitBang(new Asm(), 3, bytesOf("slow\r\n"), 9600, 1.02).halt().hex(),
    );
    runner.stepCycles(SLICE_CYCLES);
    expect(phone(bt).toPhone).toBe("slow");
    const unpaired = setup();
    const bt2 = unpaired.device("hc05-bluetooth");
    unpaired.runner.load(
      bitBang(new Asm(), 3, bytesOf("slow\r\n"), 9600).halt().hex(),
    );
    unpaired.runner.stepCycles(SLICE_CYCLES);
    expect(phone(bt2).toPhone).toBe("");
  });

  it("a line the phone sends arrives on D2 as bits a sampling loop reads back", () => {
    const { runner, device, notes } = setup();
    const bt = device("hc05-bluetooth");
    bt.setScene("paired", true);
    const a = new Asm();
    a.cbi(DDRD, 2).sbi(PORTD, 2); // SoftwareSerial's RX: an input, pulled up
    receive(a, 2, 3, 9600).halt();
    runner.load(a.hex());
    runner.stepCycles(1000);
    bt.setScene("message", "U"); // 0x55, then CR LF
    runner.stepCycles(2 * SLICE_CYCLES);
    expect(received(runner.cpu().data, 2, 3)).toEqual([0x55, 0x0d, 0x0a]);
    expect(notes).toEqual([]);
  });

  it("idles high on the RX pin whether or not the sketch pulls it up", () => {
    const { runner } = setup();
    const a = new Asm();
    a.cbi(DDRD, 2).cbi(PORTD, 2); // a plain INPUT
    a.in(20, PIND).halt();
    runner.load(a.hex());
    runner.stepCycles(100);
    expect((runner.cpu().data[20] >> 2) & 1).toBe(1);
  });

  it("in AT mode (EN high) at 38400 the module answers a bit-banged AT with OK, read back on D2", () => {
    const { runner, device } = setup();
    const bt = device("hc05-bluetooth");
    bt.write("en", { kind: "level", level: 1 }, 0);
    expect(bt.serial!.baud).toBe(38400);
    const a = new Asm();
    a.cbi(DDRD, 2).sbi(PORTD, 2);
    bitBang(a, 3, bytesOf("AT\r\n"), 38400);
    receive(a, 2, 4, 38400).halt();
    runner.load(a.hex());
    runner.stepCycles(2 * SLICE_CYCLES);
    expect(String.fromCharCode(...received(runner.cpu().data, 2, 4))).toBe(
      "OK\r\n",
    );
  });

  it("a sketch at 9600 talking to the module in AT mode (38400) gets nothing it can use", () => {
    const { runner, device } = setup();
    const bt = device("hc05-bluetooth");
    bt.write("en", { kind: "level", level: 1 }, 0);
    const got: number[] = [];
    const receive0 = bt.serial!.receive.bind(bt.serial);
    bt.serial!.receive = (b, t) => {
      got.push(...b);
      receive0(b, t);
    };
    runner.load(bitBang(new Asm(), 3, bytesOf("AT\r\n"), 9600).halt().hex());
    runner.stepCycles(2 * SLICE_CYCLES);
    // Sampled at 38400, 9600's bits are framing errors or garbage, never "AT".
    expect(String.fromCharCode(...got)).not.toContain("AT");
    expect(bt.serial!.transmit(64, 0)).not.toEqual(bytesOf("OK\r\n"));
  });

  it("the bus servo adapter's 1 000 000 baud is too fast: a note, once, and nothing decoded", () => {
    const { runner, notes, device } = setup(unoServoBus(), false);
    const bus = device("bus-servo-adapter");
    const receive = vi.fn();
    bus.serial!.receive = receive;
    expect(bus.serial!.baud).toBeGreaterThan(SOFT_SERIAL_MAX_BAUD);
    const a = new Asm();
    a.cbi(DDRB, 2).sbi(PORTB, 2); // D10 (PB2): SoftwareSerial's RX, pulled up
    // A PING to ID 1 on D11 (PB3) at SoftwareSerial's fastest; the adapter listens at 1 M.
    bitBang(a, 3, [0xff, 0xff, 0x01, 0x02, 0x01, 0xfb], 115200, 1, "B").halt();
    runner.load(a.hex());
    runner.stepCycles(2 * SLICE_CYCLES);
    expect(receive).not.toHaveBeenCalled();
    expect(notes).toEqual([
      "SoftwareSerial can't run at 1000000 baud on an Uno (115200 at most); Bus Servo Adapter (A) on D10 needs the hardware UART, D0 (RX) and D1 (TX)",
    ]);
  });

  it("the worker passes the note on: an HC-05 set to 230400 by AT+UART, under SoftwareSerial", () => {
    const out: AvrOut[] = [];
    const h = createAvrHandler((m) => out.push(m), { reportMs: 1000 });
    try {
      const d = unoBluetooth();
      h.handle({
        type: "design",
        design: d,
        boardId: boardOf(d, "arduino-uno-r3").id,
      });
      const bt = h
        .board()!
        .devices.find((sd) => sd.device?.type === "hc05-bluetooth")!.device!;
      bt.write("en", { kind: "level", level: 1 }, 0);
      bt.serial!.receive(bytesOf("AT+UART=230400,0,0\r\n"), 0);
      expect(bt.serial!.transmit(64, 0)).toEqual(bytesOf("OK\r\n"));
      bt.write("en", { kind: "level", level: 0 }, 0);
      expect(bt.serial!.baud).toBe(230400);
      h.handle({
        type: "load",
        hex: new Asm().cbi(DDRD, 2).sbi(PORTD, 2).halt().hex(),
      });
      h.runner()!.stepCycles(1000);
      expect(out.filter((m) => m.type === "note")).toEqual([
        {
          type: "note",
          message:
            "SoftwareSerial can't run at 230400 baud on an Uno (115200 at most); HC-05 Bluetooth module on D2 needs the hardware UART, D0 (RX) and D1 (TX)",
        },
      ]);
    } finally {
      h.dispose();
    }
  });
});

describe("a serial device on D0/D1 shares Serial (USART0) with the terminal", () => {
  /** Serial.begin at UBRR0 `ubrr` (103: 9600), send `text`, then read two bytes into r20 and r21. */
  const echo = (ubrr: number, text: string) => {
    const a = new Asm();
    a.store(UBRR0L, ubrr);
    a.store(UCSR0B, 0x18); // RXEN0 | TXEN0
    for (const c of bytesOf(text)) a.waitSet(UCSR0A, 5).store(UDR0, c); // UDRE0, then the byte
    a.waitSet(UCSR0A, 7).lds(20, UDR0); // RXC0
    a.waitSet(UCSR0A, 7).lds(21, UDR0);
    return a.halt().hex();
  };

  it("the sketch's bytes reach the terminal and the module; the phone's line lands in UDR0", () => {
    const { runner, device, serial } = setup(unoBluetooth("uart"));
    const bt = device("hc05-bluetooth");
    bt.setScene("paired", true);
    runner.load(echo(103, "hi\r\n"));
    runner.stepCycles(SLICE_CYCLES);
    expect(String.fromCharCode(...serial)).toBe("hi\r\n");
    expect(phone(bt).toPhone).toBe("hi");
    bt.setScene("message", "x");
    runner.stepCycles(2 * SLICE_CYCLES);
    const data = runner.cpu().data;
    expect([data[20], data[21]]).toEqual([0x78, 0x0d]);
  });

  it("at another baud (19200 against the module's 9600) the bytes are lost both ways", () => {
    const { runner, device, serial } = setup(unoBluetooth("uart"));
    const bt = device("hc05-bluetooth");
    bt.setScene("paired", true);
    runner.load(echo(51, "hi\r\n"));
    runner.stepCycles(SLICE_CYCLES);
    expect(String.fromCharCode(...serial)).toBe("hi\r\n"); // the terminal follows the sketch's baud
    expect(phone(bt).toPhone).toBe("");
    bt.setScene("message", "x");
    runner.stepCycles(2 * SLICE_CYCLES);
    const data = runner.cpu().data;
    expect([data[20], data[21]]).toEqual([0, 0]);
    expect(data[UCSR0A] & 0x80).toBe(0); // nothing received
    expect(bt.serial!.transmit(64, 0)).toEqual([]); // and gone from the module
  });

  it("typed bytes and the module's bytes share the receiver", () => {
    const { runner, device } = setup(unoBluetooth("uart"));
    const bt = device("hc05-bluetooth");
    bt.setScene("paired", true);
    runner.load(echo(103, ""));
    runner.stepCycles(1000);
    runner.serialWrite(Uint8Array.of(0x71)); // 'q' typed in the terminal
    bt.setScene("message", "x");
    runner.stepCycles(2 * SLICE_CYCLES);
    const data = runner.cpu().data;
    expect([data[20], data[21]]).toEqual([0x71, 0x78]);
  });
});

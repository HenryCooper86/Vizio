// @vitest-environment node
// The AVR runner against SimBoards from fixture designs, with hand-assembled
// programs (./asm.ts). Register addresses are the ATmega328P datasheet's
// (§36, Register Summary): I/O addresses for IN/OUT/SBI, data addresses for
// LDS/STS.

import { afterEach, describe, expect, it, vi } from "vitest";
import type { Drive, SimBoard } from "../../../src/sim/types";
import { builtAvr, nanoBench, unoBench } from "../fixtures";
import { Asm } from "./asm";
import {
  CATCHUP_MS,
  CPU_HZ,
  SLICE_CYCLES,
  createAvrRunner,
  type PinChange,
} from "./runner";

// I/O addresses.
const PINB = 0x03;
const DDRB = 0x04;
const PORTB = 0x05;
const PIND = 0x09;
const DDRD = 0x0a;
const TCCR0A = 0x24;
const TCCR0B = 0x25;
const OCR0A = 0x27;
// Data addresses.
const TIMSK0 = 0x6e;
const ADCL = 0x78;
const ADCH = 0x79;
const ADCSRA = 0x7a;
const ADMUX = 0x7c;
const TWBR = 0xb8;
const TWSR = 0xb9;
const TWDR = 0xbb;
const TWCR = 0xbc;
const UCSR0A = 0xc0;
const UCSR0B = 0xc1;
const UBRR0L = 0xc4;
const UDR0 = 0xc6;

function setup(which: "uno" | "nano" = "uno") {
  const { sim, board } =
    which === "uno"
      ? builtAvr(unoBench(), "arduino-uno-r3")
      : builtAvr(nanoBench(), "arduino-nano");
  const serial: number[] = [];
  const changes: PinChange[] = [];
  let ticks = 0;
  const tick = sim.tick.bind(sim);
  const spied: SimBoard = Object.assign(
    Object.create(Object.getPrototypeOf(sim)),
    sim,
    {
      tick(dt: number) {
        ticks += dt;
        tick(dt);
      },
    },
  );
  const runner = createAvrRunner({
    board: spied,
    variant: which,
    onSerial: (b) => serial.push(...b),
    onPins: (c) => changes.push(...c),
  });
  const device = (type: string) =>
    sim.devices.find((sd) => sd.device?.type === type)!.device!;
  const reg = (r: number) => runner.cpu().data[r];
  const reg16 = (lo: number) => reg(lo) | (reg(lo + 1) << 8);
  return {
    sim,
    board,
    runner,
    serial,
    changes,
    ticks: () => ticks,
    device,
    reg,
    reg16,
  };
}

const on = (changes: PinChange[], pin: string) =>
  changes.filter((c) => c.pin === pin);

describe("the AVR runner", () => {
  it("blinks pin 13 (PB5): the board sees each level at the cycle the program sets it", () => {
    const a = new Asm();
    a.sbi(DDRB, 5); // 2 cycles
    a.label("loop").sbi(PINB, 5); // writing PINB toggles PORTB5: 2 cycles
    a.ldi(18, 50); // 1
    a.label("outer")
      .ldi(24, 40000 & 0xff)
      .ldi(25, 40000 >> 8); // 2
    a.label("inner").sbiw(24, 1).brne("inner"); // 40000 × 4 − 1 = 159 999
    a.dec(18).brne("outer"); // 3 per outer pass, 2 on the last
    a.rjmp("loop"); // 2
    // One pass: 2 + 1 + (49 × 160 004 + 160 003) + 2 = 8 000 204 cycles, about 0.5 s.
    const PERIOD = 2 + 1 + 49 * 160_004 + 160_003 + 2;

    const { runner, changes } = setup();
    runner.load(a.hex());
    runner.stepCycles(3 * PERIOD + 1000);
    const d13 = on(changes, "d13");
    expect(d13.map((c) => c.drive)).toEqual([
      { kind: "level", level: 0 }, // DDRB5 set: an output, low
      { kind: "level", level: 1 },
      { kind: "level", level: 0 },
      { kind: "level", level: 1 },
      { kind: "level", level: 0 },
    ]);
    expect(d13[2].cycle - d13[1].cycle).toBe(PERIOD);
    expect(d13[3].cycle - d13[2].cycle).toBe(PERIOD);
    expect(d13[4].cycle - d13[3].cycle).toBe(PERIOD);
    expect(PERIOD / CPU_HZ).toBeCloseTo(0.5, 3);
    // No other pin moved.
    expect(changes.every((c) => c.pin === "d13")).toBe(true);
  });

  it("runs exactly the cycles asked and ticks the board 10 ms per 160 000-cycle slice", () => {
    const a = new Asm().halt();
    const { runner, sim, ticks } = setup();
    runner.load(a.hex());
    runner.stepCycles(SLICE_CYCLES - 2);
    expect(ticks()).toBe(0);
    // rjmp takes 2 cycles: the run stops on the first instruction boundary at or past the target.
    expect(runner.cycles()).toBe(SLICE_CYCLES - 2);
    runner.stepCycles(2);
    expect(runner.cycles()).toBe(SLICE_CYCLES);
    expect(ticks()).toBe(10);
    runner.stepCycles(5 * SLICE_CYCLES);
    expect(ticks()).toBe(60);
    expect(sim.now()).toBe(60);
  });

  it("reads the TCRT5000's AO through the ADC and its DO on a port pin", () => {
    const a = new Asm();
    a.store(ADMUX, 0x40); // REFS0: AVCC reference; channel 0 (A0)
    a.store(ADCSRA, 0xc7); // ADEN | ADSC | ÷128
    a.waitClear(ADCSRA, 6); // ADSC clears when the conversion is done
    a.lds(20, ADCL).lds(21, ADCH);
    a.in(22, PIND);
    a.halt();
    for (const dark of [true, false]) {
      const { runner, device, reg, reg16 } = setup();
      device("tcrt5000").setScene("dark", dark);
      runner.load(a.hex());
      runner.stepCycles(20_000);
      // Dark: AO at its VCC, the Uno's 5 V, the reference: full scale.
      expect(reg16(20)).toBe(dark ? 1023 : 0);
      expect((reg(22) >> 2) & 1).toBe(dark ? 1 : 0); // DO on D2 (PD2)
    }
  });

  it("reads the Nano's A6, an ADC-only pin, on channel 6", () => {
    const a = new Asm();
    a.store(ADMUX, 0x46); // AVCC, channel 6
    a.store(ADCSRA, 0xc7);
    a.waitClear(ADCSRA, 6);
    a.lds(20, ADCL).lds(21, ADCH);
    a.halt();
    const { runner, device, reg16 } = setup("nano");
    device("tcrt5000").setScene("dark", true);
    runner.load(a.hex());
    runner.stepCycles(20_000);
    expect(reg16(20)).toBe(1023);
  });

  it("talks I²C to the MPU-6050: WHO_AM_I by a register read, a register write read back, a missing address NACKed", () => {
    const a = new Asm();
    const TWINT = 0x80;
    const TWSTA = 0x20;
    const TWSTO = 0x10;
    const TWEN = 0x04;
    const start = () => a.store(TWCR, TWINT | TWSTA | TWEN).waitSet(TWCR, 7);
    const send = (b: number) =>
      a
        .store(TWDR, b)
        .store(TWCR, TWINT | TWEN)
        .waitSet(TWCR, 7);
    const stop = () => a.store(TWCR, TWINT | TWSTO | TWEN).waitClear(TWCR, 4);
    a.store(TWBR, 72); // 100 kHz at 16 MHz, as Wire sets
    // WHO_AM_I: START, SLA+W, 0x75, repeated START, SLA+R, read with NACK, STOP.
    start();
    send(0x68 << 1);
    a.lds(23, TWSR); // 0x18: SLA+W sent, ACK
    send(0x75);
    start();
    send((0x68 << 1) | 1);
    a.store(TWCR, TWINT | TWEN).waitSet(TWCR, 7); // read one byte, NACK
    a.lds(20, TWDR);
    stop();
    // PWR_MGMT_1 (0x6B, 0x40 at reset) := 0, then read it back.
    start();
    send(0x68 << 1);
    send(0x6b);
    send(0x00);
    stop();
    start();
    send(0x68 << 1);
    send(0x6b);
    start();
    send((0x68 << 1) | 1);
    a.store(TWCR, TWINT | TWEN).waitSet(TWCR, 7);
    a.lds(21, TWDR);
    stop();
    // Nothing at 0x3C on this board.
    start();
    send(0x3c << 1);
    a.lds(22, TWSR); // 0x20: SLA+W sent, NACK
    stop();
    a.halt();

    const { runner, reg } = setup();
    runner.load(a.hex());
    runner.stepCycles(200_000);
    expect(reg(23) & 0xf8).toBe(0x18);
    expect(reg(20)).toBe(0x68);
    expect(reg(21)).toBe(0x00);
    expect(reg(22) & 0xf8).toBe(0x20);
  });

  it("sends Serial bytes out and delivers typed bytes into UDR0 at the baud rate", () => {
    const a = new Asm();
    a.store(UBRR0L, 103); // 9600 baud at 16 MHz
    a.store(UCSR0B, 0x18); // RXEN0 | TXEN0
    a.ldi(16, 0x41).sts(UDR0, 16); // 'A'
    a.label("rx").waitSet(UCSR0A, 7); // RXC0
    a.lds(20, UDR0);
    a.waitSet(UCSR0A, 5); // UDRE0
    a.sts(UDR0, 20); // echo it
    a.rjmp("rx");
    const CHAR = (103 + 1) * 16 * 10; // cycles per 8N1 character

    const { runner, serial, reg } = setup();
    runner.load(a.hex());
    runner.stepCycles(1000);
    expect(serial).toEqual([0x41]);
    runner.serialWrite(new TextEncoder().encode("xy"));
    runner.stepCycles(CHAR + 200);
    expect(reg(20)).toBe(0x78);
    expect(serial).toEqual([0x41, 0x78]);
    // The second byte lands one character time after the first.
    runner.stepCycles(CHAR);
    expect(serial).toEqual([0x41, 0x78, 0x79]);
  });

  it("times the HC-SR04's echo on the cycle clock: 200 µs after Trig falls, as long as the model's pulse", () => {
    const a = new Asm();
    a.sbi(DDRB, 3); // D11, Trig: an output
    a.sbi(PORTB, 3);
    a.ldi(16, 53).label("t").dec(16).brne("t"); // about 10 µs
    a.cbi(PORTB, 3);
    a.ldi(24, 0).ldi(25, 0).ldi(26, 0).ldi(27, 0);
    a.label("low").adiw(26, 1).sbis(PINB, 4).rjmp("low"); // 5 cycles a pass while Echo (D12) is low
    a.label("high").adiw(24, 1).sbic(PINB, 4).rjmp("high"); // 5 cycles a pass while it is high
    a.halt();

    const { runner, device, reg16 } = setup();
    device("hc-sr04").setScene("distance", 42);
    runner.load(a.hex());
    runner.stepCycles(16 * 5000);
    const us = (n: number) => (n * 5 * 1e6) / CPU_HZ;
    // 42 cm × 58 µs/cm (the model's "uS / 58 = centimeters").
    expect(Math.abs(us(reg16(24)) - 42 * 58)).toBeLessThanOrEqual(1);
    expect(Math.abs(us(reg16(26)) - 200)).toBeLessThanOrEqual(1);
  });

  it("measures Timer0's fast PWM on OC0A (pin 6) as one pwm drive", () => {
    const a = new Asm();
    a.sbi(DDRD, 6);
    a.ldi(16, 0x83).out(TCCR0A, 16); // COM0A1 | WGM01 | WGM00: fast PWM, non-inverting
    a.ldi(16, 64).out(OCR0A, 16);
    a.ldi(16, 0x03).out(TCCR0B, 16); // ÷64
    a.halt();
    const { runner, changes } = setup();
    runner.load(a.hex());
    runner.stepCycles(CPU_HZ / 10);
    const d6 = on(changes, "d6");
    const last = d6[d6.length - 1].drive as Extract<Drive, { kind: "pwm" }>;
    expect(last.kind).toBe("pwm");
    const hz = CPU_HZ / 64 / 256; // 976.5625 Hz
    const duty = (64 + 1) / 256; // high from BOTTOM through the compare match
    expect(Math.abs(last.freqHz - hz) / hz).toBeLessThan(0.05);
    expect(Math.abs(last.duty - duty) / duty).toBeLessThan(0.05);
    // The pwm is reported once, not as hundreds of edges.
    expect(d6.length).toBeLessThan(10);
  });

  it("refuses a HEX file with a bad checksum and keeps the old program", () => {
    const { runner } = setup();
    runner.load(new Asm().halt().hex());
    expect(() => runner.load(":0100000000FE\n:00000001FF\n")).toThrow(
      /checksum/,
    );
    expect(runner.loaded()).toBe(true);
    runner.stepCycles(10);
  });

  it("reset floats every pin the program drove; a new board gets what the AVR drives", () => {
    const a = new Asm();
    a.sbi(DDRB, 5).sbi(PORTB, 5).halt();
    const { runner, changes, sim } = setup();
    runner.load(a.hex());
    runner.stepCycles(100);
    expect(on(changes, "d13").map((c) => c.drive)).toEqual([
      { kind: "level", level: 0 },
      { kind: "level", level: 1 },
    ]);
    const writes: [string, Drive][] = [];
    const next: SimBoard = Object.assign(
      Object.create(Object.getPrototypeOf(sim)),
      sim,
      {
        write: (pin: string, d: Drive) => writes.push([pin, d]),
      },
    );
    runner.setBoard(next);
    expect(writes).toContainEqual(["d13", { kind: "level", level: 1 }]);
    changes.length = 0;
    runner.reset();
    expect(on(changes, "d13").map((c) => c.drive)).toEqual([{ kind: "float" }]);
  });
});

/** Timer0 overflowing every 1 024 cycles into an ISR, as Arduino's millis() does, around a busy loop. */
function millisLike() {
  const a = new Asm();
  a.rjmp("main");
  a.org(0x20).reti(); // TIMER0_OVF vector
  a.label("main").ldi(16, 0x03).out(TCCR0B, 16); // ÷64
  a.store(TIMSK0, 0x01); // TOIE0
  a.sei().halt();
  return a.hex();
}

/**
 * A started runner on a clock of the test's own: time passes only while the
 * runner sleeps and by `cost` ms for each 10 ms slice it runs, so what the
 * pacing does never depends on how busy this machine is.
 */
function paced(cost: number) {
  let t = 0;
  let ids = 0;
  let queue: { id: number; at: number; fn: () => void }[] = [];
  const add = (fn: () => void, ms = 0) => {
    queue.push({ id: ++ids, at: t + ms, fn });
    return ids;
  };
  const drop = (id: number) => {
    queue = queue.filter((q) => q.id !== id);
  };
  vi.stubGlobal("setTimeout", add);
  vi.stubGlobal("setImmediate", (fn: () => void) => add(fn));
  vi.stubGlobal("clearTimeout", drop);
  vi.stubGlobal("clearImmediate", drop);
  const { sim } = builtAvr(unoBench(), "arduino-uno-r3");
  const tick = sim.tick.bind(sim);
  const board: SimBoard = Object.assign(Object.create(Object.getPrototypeOf(sim)), sim, {
    tick(dt: number) {
      t += cost;
      tick(dt);
    },
  });
  const speeds: [number, number][] = [];
  const runner = createAvrRunner({
    board,
    variant: "uno",
    onSerial: () => {},
    onSpeed: (x, capacity) => speeds.push([x, capacity]),
    now: () => t,
  });
  runner.load(millisLike());
  return {
    runner,
    speeds,
    waiting: () => queue.length,
    avrMs: () => runner.cycles() / (CPU_HZ / 1000),
    now: () => t,
    /** Let `ms` go by with the runner given its turns. */
    pass(ms: number) {
      const end = t + ms;
      while (t < end) {
        const next = queue.reduce<(typeof queue)[number] | null>((a, b) => (a && a.at <= b.at ? a : b), null);
        if (!next || next.at > end) {
          t = end;
          return;
        }
        drop(next.id);
        t = Math.max(t, next.at);
        next.fn();
      }
    },
    /** `ms` in which the runner gets no turn at all. */
    stall(ms: number) {
      t += ms;
    },
  };
}

describe("pacing", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("keeps to real time, sleeping off what it has to spare, and reports its speed once a second", () => {
    const p = paced(2);
    p.runner.start();
    p.pass(3100);
    expect(Math.abs(p.avrMs() - p.now())).toBeLessThanOrEqual(2 * 10);
    expect(p.speeds).toHaveLength(3);
    for (const [speed, capacity] of p.speeds) {
      expect(speed).toBeGreaterThan(0.97);
      expect(speed).toBeLessThan(1.03);
      expect(capacity).toBeCloseTo(5, 1); // 10 ms of AVR time for each 2 ms spent
    }
    p.runner.stop();
    expect(p.runner.running()).toBe(false);
    expect(p.waiting()).toBe(0);
    const at = p.runner.cycles();
    p.pass(500);
    expect(p.runner.cycles()).toBe(at);
  });

  it("catches up after a short stall, and drops what is past the cap after a long one", () => {
    const p = paced(2);
    p.runner.start();
    p.pass(500);
    p.stall(CATCHUP_MS - 50);
    p.pass(500);
    expect(Math.abs(p.avrMs() - p.now())).toBeLessThanOrEqual(2 * 10);
    p.stall(2000);
    p.pass(1000);
    const lost = p.now() - p.avrMs();
    expect(lost).toBeGreaterThan(2000 - CATCHUP_MS - 2 * 10);
    expect(lost).toBeLessThan(2000 - CATCHUP_MS + 2 * 10);
    p.runner.stop();
  });

  it("says so when it can't keep up, and still gives other work its turn", () => {
    const p = paced(20); // twice as slow as the chip
    p.runner.start();
    p.pass(3100);
    expect(p.speeds.length).toBeGreaterThanOrEqual(2);
    for (const [speed, capacity] of p.speeds) {
      expect(speed).toBeCloseTo(0.5, 1);
      expect(capacity).toBeCloseTo(0.5, 1);
    }
    p.runner.stop();
  });

  // Processor time, not the wall clock's, so other programs on this machine don't count against it. Skipped on CI's
  // shared runners (set VIZIO_AVR_SPEED=1 to run it there); lab/test asserts the speed in the image, in real time.
  it.skipIf(!!process.env.CI && !process.env.VIZIO_AVR_SPEED)("emulates a second of the chip in less than a second of processor time", () => {
    const { runner } = setup();
    runner.load(millisLike());
    runner.stepCycles(CPU_HZ / 4); // compiled by now
    const before = process.cpuUsage();
    runner.stepCycles(CPU_HZ);
    const used = process.cpuUsage(before);
    const s = (used.user + used.system) / 1e6;
    process.stderr.write(`AVR speed: ${(1 / s).toFixed(1)}× real time (${(CPU_HZ / s / 1e6).toFixed(0)} M cycles/s)\n`);
    expect(s).toBeLessThan(1);
  });
});

// @vitest-environment node
// The SPI master (R209): hand-assembled programs write SPDR on an Uno with an
// SSD1331 screen (SCK D13, MOSI D11, CS D7, DC D2) and an Arducam Mini 2MP
// Plus (CS D8, MISO D12), and the device models see what the chip put on the
// wire, with CS and DC already where the sketch left them.

import { describe, expect, it } from "vitest";
import { runChecks } from "../../../src/checks";
import { builder } from "../../../src/checks/testing";
import type { Design } from "../../../src/design/types";
import { simModel } from "../../../src/sim/model";
import { Asm } from "./asm";
import { createAvrRunner } from "./runner";
import { chipOf } from "./chips";
import { portPins } from "./pins";
import { attachSpi, type SpiPort } from "./spi";

// I/O addresses (ATmega328P datasheet §36, Register Summary).
const DDRB = 0x04;
const PORTB = 0x05;
const DDRD = 0x0a;
const PORTD = 0x0b;
const SPCR = 0x2c;
const SPSR = 0x2d;
const SPDR = 0x2e;

function design(): Design {
  const b = builder();
  const uno = b.add("arduino-uno-r3");
  const scr = b.add("ssd1331-oled-96x64");
  const cam = b.add("arducam-mini-2mp-plus");
  b.wire([scr, "sck"], [uno, "d13"]);
  b.wire([scr, "mosi"], [uno, "d11"]);
  b.wire([scr, "cs"], [uno, "d7"]);
  b.wire([scr, "dc"], [uno, "d2"]);
  b.wire([cam, "sck"], [uno, "d13"]);
  b.wire([cam, "mosi"], [uno, "d11"]);
  b.wire([cam, "miso"], [uno, "d12"]);
  b.wire([cam, "cs"], [uno, "d8"]);
  b.wire([scr, "rst"], [uno, "d4"]);
  b.wire([scr, "vcc"], [uno, "5v"]);
  b.wire([scr, "gnd"], [uno, "gnd1"]);
  b.wire([cam, "vcc"], [uno, "5v"]);
  b.wire([cam, "gnd"], [uno, "gnd2"]);
  b.wire([cam, "sda"], [uno, "a4"]);
  b.wire([cam, "scl"], [uno, "a5"]);
  return b.design;
}

function setup() {
  const d = design();
  const board = d.parts.find((p) => p.type === "arduino-uno-r3")!;
  const sim = simModel(d, runChecks(d), board.id);
  const device = (type: string) => sim.devices.find((sd) => sd.device?.type === type)!.device!;
  const screen = device("ssd1331-oled-96x64");
  const camera = device("arducam-mini-2mp-plus");
  /** The level the sketch drives on a board pin right now (-1: not driving it). */
  const driven = (pin: string) => {
    const v = sim.visuals().get(board.id);
    const st = v?.kind === "board" ? v.pins[pin] : undefined;
    return st?.kind === "out" ? st.level : -1;
  };
  const seen: { to: string; bytes: number[]; cs: number; dc: number }[] = [];
  const spy = (dev: typeof screen, to: string) => {
    const w = dev.spiWrite?.bind(dev);
    if (w)
      dev.spiWrite = (bytes, t) => {
        seen.push({ to, bytes: Array.from(bytes), cs: driven("d7"), dc: driven("d2") });
        w(bytes, t);
      };
    const x = dev.spiExchange?.bind(dev);
    if (x)
      dev.spiExchange = (bytes, t) => {
        seen.push({ to, bytes: Array.from(bytes), cs: driven("d8"), dc: driven("d2") });
        return x(bytes, t);
      };
  };
  spy(screen, "screen");
  spy(camera, "camera");
  const runner = createAvrRunner({ board: sim, variant: "uno", onSerial: () => {} });
  return { sim, screen, camera, seen, runner };
}

/** Send r16's byte and wait for SPIF. */
const xfer = (a: Asm, byte: number) => {
  const w = a.fresh();
  a.ldi(16, byte).out(SPDR, 16);
  a.label(w).in(17, SPSR).sbrs(17, 7).rjmp(w); // SBIS reaches only I/O 0-31
  a.in(21, SPDR); // the byte clocked back
};

function program(spcr: number, body: (a: Asm) => void) {
  const a = new Asm();
  a.ldi(16, 0x28).out(DDRB, 16); // SCK (PB5) and MOSI (PB3) out
  a.sbi(DDRB, 0); // D8: the camera's CS
  a.ldi(16, 0x84).out(DDRD, 16); // D7 and D2 out
  a.sbi(PORTB, 0); // camera CS high
  a.ldi(16, spcr).out(SPCR, 16);
  body(a);
  a.halt();
  return a.hex();
}

describe("the SPI master", () => {
  it("hands each SPDR byte to the screen on SCK/MOSI, with CS and DC as the sketch had set them", () => {
    const { runner, seen, screen } = setup();
    runner.load(
      program(0x50, (a) => {
        a.cbi(PORTD, 7).cbi(PORTD, 2); // CS low, DC low: a command
        xfer(a, 0x15);
        a.sbi(PORTD, 2); // DC high: data
        xfer(a, 0x00);
        xfer(a, 0x5f);
        a.sbi(PORTD, 7); // CS high: the screen ignores what follows
        xfer(a, 0x99);
      }),
    );
    runner.stepCycles(5000);
    const s = seen.filter((x) => x.to === "screen");
    expect(s.map((x) => x.bytes[0])).toEqual([0x15, 0x00, 0x5f, 0x99]);
    expect(s.map((x) => [x.cs, x.dc])).toEqual([
      [0, 0],
      [0, 1],
      [0, 1],
      [1, 1],
    ]);
    // The camera shares the bus: it saw every byte too, with its own CS high, so it answers nothing.
    expect(seen.filter((x) => x.to === "camera").map((x) => x.cs)).toEqual([1, 1, 1, 1]);
    expect(screen.visual(0)).toMatchObject({ kind: "screen" });
  });

  it("moves the screen's picture: a window and a red pixel written over SPI", () => {
    const { runner, screen } = setup();
    const version = () => (screen.visual(0) as { version: number }).version;
    const before = version();
    runner.load(
      program(0x50, (a) => {
        a.cbi(PORTD, 7).cbi(PORTD, 2);
        xfer(a, 0xaf); // display on
        xfer(a, 0x15); // columns
        a.sbi(PORTD, 2);
        xfer(a, 0);
        xfer(a, 95);
        a.cbi(PORTD, 2);
        xfer(a, 0x75); // rows
        a.sbi(PORTD, 2);
        xfer(a, 0);
        xfer(a, 63);
        a.sbi(PORTD, 7).cbi(PORTD, 7).sbi(PORTD, 2);
        xfer(a, 0xf8); // RGB565 red
        xfer(a, 0x00);
        a.sbi(PORTD, 7);
      }),
    );
    runner.stepCycles(8000);
    expect(version()).toBeGreaterThan(before);
  });

  it("clocks the Arducam's answer back into SPDR", () => {
    const { runner } = setup();
    runner.load(
      program(0x50, (a) => {
        a.cbi(PORTB, 0); // camera CS low
        xfer(a, 0x80); // write register 0 …
        xfer(a, 0x55); // … with 0x55
        a.sbi(PORTB, 0);
        a.cbi(PORTB, 0);
        xfer(a, 0x00); // read register 0
        xfer(a, 0x00); // the value clocks out
        a.sbi(PORTB, 0);
        a.sts(0x0200, 21); // keep it
      }),
    );
    runner.stepCycles(8000);
    expect(runner.cpu().data[0x0200]).toBe(0x55);
  });

  it("loses the byte and reads 0 in another mode or LSB first", () => {
    for (const spcr of [0x58, 0x54, 0x70]) {
      const { runner, seen } = setup();
      runner.load(
        program(spcr, (a) => {
          a.cbi(PORTB, 0);
          xfer(a, 0x80);
          xfer(a, 0x55);
          xfer(a, 0x00);
          a.sts(0x0200, 21);
        }),
      );
      runner.stepCycles(8000);
      expect(seen, `SPCR ${spcr.toString(16)}`).toEqual([]);
      expect(runner.cpu().data[0x0200]).toBe(0);
    }
  });

  it("takes a byte at the chip's rate: 8 clocks at the divider, 32 cycles at /4", () => {
    const calls: number[] = [];
    let cycle = 0;
    let done: number | null = null;
    const port = {
      isMaster: true,
      spiMode: 0 as const,
      dataOrder: "msbFirst" as const,
      transferCycles: 32,
      completeTransfer: (v: number) => (done = v),
      onByte: (_v: number) => {},
    } satisfies SpiPort;
    const sim = setup().sim;
    const cpu = { addClockEvent: (fn: () => void, c: number) => (calls.push(c), cycle += c, fn()) };
    attachSpi(port, cpu, () => sim, { sck: "d13", mosi: "d11" });
    port.onByte(0x12);
    expect(calls).toEqual([32]);
    expect(done).toBe(0xff); // the camera's CS is high: its MISO floats high, as the bridge says
    expect(cycle).toBe(32);
  });

  it("has SCK and MOSI on the chip's SPI pins: PB5 and PB3 on the Uno and Nano, PB1 and PB2 on the Mega", () => {
    const where = (v: "uno" | "nano" | "mega") => {
      const c = chipOf(v);
      const p = (id: string) => portPins(v).find((x) => x.id === id);
      return [p(c.sck), p(c.mosi)].map((x) => `${x?.port}${x?.bit}`);
    };
    expect(where("uno")).toEqual(["B5", "B3"]);
    expect(where("nano")).toEqual(["B5", "B3"]);
    expect(where("mega")).toEqual(["B1", "B2"]);
  });
});

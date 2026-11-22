// @vitest-environment node
// The Mega 2560 on the AVR runner (R177): the ATmega2560's description in
// ./chips.ts and the pin map in ./pins.ts, with hand-assembled programs
// (./asm.ts) that use what an Uno doesn't have: ports in extended I/O, a
// second USART, ADC channels past 7, the TWI on D20/D21, a 16-bit timer's
// output on port L and an external interrupt on port E. Register addresses
// are avr-libc's iomxx0_1.h (I/O addresses for IN/OUT/SBI, data addresses
// for LDS/STS). A compiled Arduino sketch runs on it in lab/test/avr.test.ts.

import { describe, expect, it } from "vitest";
import { getPart } from "../../../src/parts/catalog";
import { resolvePins } from "../../../src/parts/types";
import type { Drive } from "../../../src/sim/types";
import { builtAvr, megaBench } from "../fixtures";
import { Asm } from "./asm";
import { ATMEGA2560, ATMEGA328P, chipOf } from "./chips";
import { adcPin, portPins, variantOf } from "./pins";
import { CPU_HZ, SLICE_CYCLES, createAvrRunner, type PinChange } from "./runner";

// I/O addresses.
const DDRB = 0x04;
const PORTB = 0x05;
const EIMSK = 0x1d;
// Data addresses.
const EICRB = 0x6a;
const ADCL = 0x78;
const ADCSRA = 0x7a;
const ADCSRB = 0x7b;
const ADMUX = 0x7c;
const TWBR = 0xb8;
const TWSR = 0xb9;
const TWDR = 0xbb;
const TWCR = 0xbc;
const UCSR0A = 0xc0;
const UCSR0B = 0xc1;
const UBRR0L = 0xc4;
const UDR0 = 0xc6;
const UCSR1A = 0xc8;
const UCSR1B = 0xc9;
const UBRR1L = 0xcc;
const UDR1 = 0xce;
const DDRL = 0x10a;
const PORTL = 0x10b;
const TCCR5A = 0x120;
const TCCR5B = 0x121;
const OCR5AL = 0x128;

const bytesOf = (s: string) => Array.from(s, (c) => c.charCodeAt(0));

function setup() {
  const { sim } = builtAvr(megaBench(), "arduino-mega-2560-r3");
  const serial: number[] = [];
  const changes: PinChange[] = [];
  const runner = createAvrRunner({
    board: sim,
    variant: "mega",
    onSerial: (b) => serial.push(...b),
    onPins: (c) => changes.push(...c),
  });
  const device = (type: string) => sim.devices.find((sd) => sd.device?.type === type)!.device!;
  const reg = (r: number) => runner.cpu().data[r];
  return { sim, runner, serial, changes, device, reg, on: (pin: string) => changes.filter((c) => c.pin === pin) };
}

describe("the Mega 2560's pins", () => {
  const def = getPart("arduino-mega-2560-r3")!;
  const pins = new Map(resolvePins(def, {}).map((p) => [p.id, p]));
  const mapped = portPins("mega");

  it("maps D0–D53 and A0–A15, each to its own port bit, and every signal pin the part has", () => {
    expect(mapped).toHaveLength(70);
    expect(new Set(mapped.map((p) => `${p.port}${p.bit}`)).size).toBe(70);
    for (const p of mapped) {
      const d = pins.get(p.id);
      expect(d, p.id).toBeDefined();
      expect(d!.kind).toBe("io");
      expect(ATMEGA2560.ports[p.port], p.id).toBeDefined();
    }
    const ids = new Set(mapped.map((p) => p.id));
    for (const d of pins.values()) if (d.kind === "io") expect(ids.has(d.id), d.id).toBe(true);
  });

  it("puts the part's PWM pins on the timers' compare outputs, and no others", () => {
    const byPort = new Map(Object.entries(ATMEGA2560.ports).map(([name, c]) => [c!.PORT, name]));
    const outputs = new Set<string>();
    for (const t of ATMEGA2560.timers) {
      outputs.add(`${byPort.get(t.compPortA)}${t.compPinA}`);
      outputs.add(`${byPort.get(t.compPortB)}${t.compPinB}`);
      if (t.OCRC) outputs.add(`${byPort.get(t.compPortC)}${t.compPinC}`);
    }
    const pwm = mapped.filter((p) => outputs.has(`${p.port}${p.bit}`)).map((p) => p.id);
    // The Arduino core's PWM pins: 2–13 and 44–46.
    expect(pwm.sort()).toEqual([...Array.from({ length: 12 }, (_, i) => `d${i + 2}`), "d44", "d45", "d46"].sort());
    for (const p of mapped) expect((pins.get(p.id)!.caps ?? []).includes("pwm"), p.id).toBe(pwm.includes(p.id));
  });

  it("has Serial on D0/D1 and Serial1–Serial3 on the pins the part calls serial, and the I²C bus on D20/D21", () => {
    expect(ATMEGA2560.usarts.map((u) => [u.name, u.rx, u.tx])).toEqual([
      ["Serial", "d0", "d1"],
      ["Serial1", "d19", "d18"],
      ["Serial2", "d17", "d16"],
      ["Serial3", "d15", "d14"],
    ]);
    const rx = new Set(ATMEGA2560.usarts.map((u) => u.rx));
    const tx = new Set(ATMEGA2560.usarts.map((u) => u.tx));
    for (const p of mapped) {
      const caps = pins.get(p.id)!.caps ?? [];
      expect(caps.includes("uart-rx"), `${p.id} rx`).toBe(rx.has(p.id));
      expect(caps.includes("uart-tx"), `${p.id} tx`).toBe(tx.has(p.id));
      expect(caps.includes("i2c-sda"), `${p.id} sda`).toBe(p.id === ATMEGA2560.sda);
      expect(caps.includes("i2c-scl"), `${p.id} scl`).toBe(p.id === ATMEGA2560.scl);
    }
    expect([ATMEGA2560.sda, ATMEGA2560.scl]).toEqual(["d20", "d21"]);
  });

  it("reads ADC channels 0–15 on A0–A15, which the part calls analog", () => {
    for (let c = 0; c <= 15; c++) {
      expect(adcPin("mega", c)).toBe(`a${c}`);
      expect(pins.get(`a${c}`)!.caps).toContain("analog");
    }
    expect(adcPin("mega", 16)).toBeNull();
    expect(adcPin("uno", 8)).toBeNull();
  });

  it("is the mega variant, an ATmega2560: 256 KB of flash, 8 KB of SRAM, 4 KB of EEPROM", () => {
    expect(variantOf("arduino-mega-2560-r3")).toBe("mega");
    const chip = chipOf("mega");
    expect([chip.name, chip.flashBytes, chip.sramBytes, chip.eepromBytes]).toEqual(["ATmega2560", 262144, 8192, 4096]);
    // The Uno's and Nano's chip is as it was.
    expect([chipOf("uno").name, chipOf("nano").flashBytes, ATMEGA328P.sramBytes, ATMEGA328P.eepromBytes]).toEqual(["ATmega328P", 32768, 2048, 1024]);
    expect(chipOf("nano").board).toBe("a Nano");
  });

  it("gives every interrupt its own vector, inside the chip's 57", () => {
    const c = ATMEGA2560;
    const vectors: number[] = [];
    for (const p of Object.values(c.ports)) {
      for (const e of p!.externalInterrupts) if (e) vectors.push(e.interrupt);
    }
    // The three pin change vectors (port E's bit 0 and port J share the second).
    vectors.push(...new Set(Object.values(c.ports).flatMap((p) => (p!.pinChange ? [p!.pinChange.pinChangeInterrupt] : []))));
    for (const t of c.timers) {
      vectors.push(t.compAInterrupt, t.compBInterrupt, t.ovfInterrupt);
      if (t.bits === 16) vectors.push(t.captureInterrupt, t.compCInterrupt);
    }
    for (const u of c.usarts) vectors.push(u.config.rxCompleteInterrupt, u.config.dataRegisterEmptyInterrupt, u.config.txCompleteInterrupt);
    vectors.push(c.twi.twiInterrupt, c.spi.spiInterrupt, c.adc.adcInterrupt, c.eeprom.eepromReadyInterrupt, c.watchdog.watchdogInterrupt);
    expect(new Set(vectors).size).toBe(vectors.length);
    // 8 external, 3 pin change, 4 + 5 + 3 + 5 + 5 + 5 timer, 12 USART, TWI, SPI, ADC, EEPROM, watchdog:
    // every vector but RESET, the analog comparator's (28) and SPM READY (40).
    expect(vectors.sort((a, b) => a - b)).toEqual(
      Array.from({ length: 56 }, (_, i) => i + 1)
        .filter((n) => n !== 28 && n !== 40)
        .map((n) => n * 2),
    );
  });
});

describe("the AVR runner as a Mega 2560", () => {
  it("drives pin 13 from PB7 and pin 42 from PL7, a port in extended I/O: the relay on D42 follows", () => {
    const a = new Asm();
    a.sbi(DDRB, 7).sbi(PORTB, 7);
    a.store(DDRL, 0x80).store(PORTL, 0x80);
    a.halt();
    const { runner, on, device } = setup();
    runner.load(a.hex());
    runner.stepCycles(SLICE_CYCLES);
    expect(on("d13").map((c) => c.drive)).toEqual([{ kind: "level", level: 0 }, { kind: "level", level: 1 }]);
    expect(on("d42").at(-1)!.drive).toEqual({ kind: "level", level: 1 });
    expect(device("relay-module-5v-1ch").visual(0)).toMatchObject({ kind: "relay" });
    // Nothing moved on an Uno's pin 13 bit (PB5 is the Mega's D11).
    expect(on("d11")).toEqual([]);
  });

  /** Serial.begin and Serial1.begin at UBRR 103 (9600), send `text` on USART `n`, then read two bytes of USART1 into r20 and r21. */
  const talk = (n: 0 | 1, text: string) => {
    const a = new Asm();
    a.store(UBRR0L, 103).store(UCSR0B, 0x18); // RXEN | TXEN
    a.store(UBRR1L, 103).store(UCSR1B, 0x18);
    const [A, UDR] = n === 0 ? [UCSR0A, UDR0] : [UCSR1A, UDR1];
    for (const c of bytesOf(text)) a.waitSet(A, 5).store(UDR, c);
    a.waitSet(UCSR1A, 7).lds(20, UDR1);
    a.waitSet(UCSR1A, 7).lds(21, UDR1);
    return a.halt().hex();
  };
  const phone = (bt: { visual(t: number): unknown }) => bt.visual(0) as { toPhone: string; fromPhone: string };

  it("Serial1 (USART1, D18/D19) reaches the HC-05 both ways and stays off the terminal", () => {
    const { runner, device, serial, reg } = setup();
    const bt = device("hc05-bluetooth");
    bt.setScene("paired", true);
    runner.load(talk(1, "hi\r\n"));
    runner.stepCycles(SLICE_CYCLES);
    expect(phone(bt).toPhone).toBe("hi");
    expect(serial).toEqual([]);
    bt.setScene("message", "x");
    runner.stepCycles(2 * SLICE_CYCLES);
    expect([reg(20), reg(21)]).toEqual([0x78, 0x0d]);
  });

  it("Serial (USART0) goes to the terminal only: the module on Serial1 hears nothing of it", () => {
    const { runner, device, serial } = setup();
    const bt = device("hc05-bluetooth");
    bt.setScene("paired", true);
    runner.load(talk(0, "hi\r\n"));
    runner.stepCycles(SLICE_CYCLES);
    expect(String.fromCharCode(...serial)).toBe("hi\r\n");
    expect(phone(bt).toPhone).toBe("");
  });

  it("reads A8 on ADC channel 8, chosen by MUX5 in ADCSRB", () => {
    const a = new Asm();
    a.store(ADMUX, 0x40); // REFS0: AVCC; MUX4:0 = 0
    a.store(ADCSRB, 0x08); // MUX5: channels 8–15
    a.store(ADCSRA, 0xc7); // ADEN | ADSC | ÷128
    a.waitClear(ADCSRA, 6);
    a.lds(20, ADCL).lds(21, ADCL + 1);
    // And channel 0 (A0, nothing wired): 0.
    a.store(ADCSRB, 0x00).store(ADCSRA, 0xc7).waitClear(ADCSRA, 6);
    a.lds(22, ADCL).lds(23, ADCL + 1);
    a.halt();
    for (const dark of [true, false]) {
      const { runner, device, reg } = setup();
      device("tcrt5000").setScene("dark", dark);
      runner.load(a.hex());
      runner.stepCycles(40_000);
      expect(reg(20) | (reg(21) << 8)).toBe(dark ? 1023 : 0);
      expect(reg(22) | (reg(23) << 8)).toBe(0);
    }
  });

  it("talks I²C on D20/D21: the MPU-6050 answers WHO_AM_I, a missing address is NACKed", () => {
    const a = new Asm();
    const start = () => a.store(TWCR, 0xa4).waitSet(TWCR, 7); // TWINT | TWSTA | TWEN
    const send = (b: number) => a.store(TWDR, b).store(TWCR, 0x84).waitSet(TWCR, 7);
    const stop = () => a.store(TWCR, 0x94).waitClear(TWCR, 4);
    a.store(TWBR, 72);
    start();
    send(0x68 << 1);
    a.lds(23, TWSR);
    send(0x75);
    start();
    send((0x68 << 1) | 1);
    a.store(TWCR, 0x84).waitSet(TWCR, 7);
    a.lds(20, TWDR);
    stop();
    start();
    send(0x3c << 1);
    a.lds(22, TWSR);
    stop();
    a.halt();
    const { runner, reg } = setup();
    runner.load(a.hex());
    runner.stepCycles(200_000);
    expect(reg(23) & 0xf8).toBe(0x18);
    expect(reg(20)).toBe(0x68);
    expect(reg(22) & 0xf8).toBe(0x20);
  });

  it("measures Timer5's fast PWM on OC5A (pin 46, PL3) as one pwm drive", () => {
    const a = new Asm();
    a.store(DDRL, 0x08);
    a.store(OCR5AL + 1, 0).store(OCR5AL, 64); // high byte first, as a 16-bit register is written
    a.store(TCCR5A, 0x81); // COM5A1 | WGM50
    a.store(TCCR5B, 0x0b); // WGM52 | ÷64: fast PWM, 8-bit
    a.halt();
    const { runner, on } = setup();
    runner.load(a.hex());
    runner.stepCycles(CPU_HZ / 10);
    const d46 = on("d46");
    const last = d46[d46.length - 1].drive as Extract<Drive, { kind: "pwm" }>;
    expect(last.kind).toBe("pwm");
    const hz = CPU_HZ / 64 / 256;
    const duty = (64 + 1) / 256;
    expect(Math.abs(last.freqHz - hz) / hz).toBeLessThan(0.05);
    expect(Math.abs(last.duty - duty) / duty).toBeLessThan(0.05);
    expect(d46.length).toBeLessThan(10);
  });

  it("takes INT5 on pin 3 (PE5) through vector 6 when the line sensor's DO rises", () => {
    const a = new Asm();
    a.rjmp("main");
    a.org(6 * 2); // INT5_vect
    a.ldi(20, 0xa5).reti();
    a.label("main");
    a.store(EICRB, 0x0c); // ISC51 | ISC50: a rising edge
    a.sbi(EIMSK, 5);
    a.sei();
    a.halt();
    const { runner, device, reg } = setup();
    runner.load(a.hex());
    runner.stepCycles(2 * SLICE_CYCLES);
    expect(reg(20)).toBe(0);
    device("tcrt5000").setScene("dark", true);
    runner.stepCycles(2 * SLICE_CYCLES);
    expect(reg(20)).toBe(0xa5);
  });

  it("says which hardware ports a device too fast for SoftwareSerial needs", () => {
    const d = megaBench();
    // The module's TXD moved from RX1 to pin 10, a SoftwareSerial pin, and its RXD's channel from TX1 to pin 11.
    const mega = d.parts.find((p) => p.type === "arduino-mega-2560-r3")!.id;
    const wires = d.wires.map((w) => {
      const move = (e: { part: string; pin: string }) =>
        e.part === mega && e.pin === "d19" ? { ...e, pin: "d10" } : e.part === mega && e.pin === "d18" ? { ...e, pin: "d11" } : e;
      return { ...w, a: move(w.a), b: move(w.b) };
    });
    const { sim } = builtAvr({ ...d, wires }, "arduino-mega-2560-r3");
    const notes: string[] = [];
    const runner = createAvrRunner({ board: sim, variant: "mega", onSerial: () => {}, onNote: (t) => notes.push(t) });
    const bt = sim.devices.find((sd) => sd.device?.type === "hc05-bluetooth")!.device!;
    // Set to 230400 by AT+UART, in AT mode (EN high).
    bt.write("en", { kind: "level", level: 1 }, 0);
    bt.serial!.receive(bytesOf("AT+UART=230400,0,0\r\n"), 0);
    bt.write("en", { kind: "level", level: 0 }, 0);
    expect(bt.serial!.baud).toBe(230400);
    // pinMode(10, INPUT_PULLUP), as SoftwareSerial.begin() does: PB4.
    runner.load(new Asm().cbi(DDRB, 4).sbi(PORTB, 4).halt().hex());
    runner.stepCycles(1000);
    expect(notes).toEqual([
      "SoftwareSerial can't run at 230400 baud on a Mega 2560 (115200 at most); HC-05 Bluetooth module on D10 needs a hardware port: Serial1 (RX D19, TX D18), Serial2 (RX D17, TX D16), Serial3 (RX D15, TX D14)",
    ]);
  });
});

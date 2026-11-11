// The DRV8833 and the N20 gear motor with encoder through every shell: the
// model, the Serial Monitor and the sketch it mirrors, and the scripted Python
// REPLs of the Pico 2, the Pi 5 and the RDK boards.

import { describe, expect, it } from "vitest";
import { runChecks } from "../checks";
import { builder } from "../checks/testing";
import type { Design } from "../design/types";
import { SERIAL_MONITOR } from "../i18n/serialMonitor";
import { PART_TEXT_NAMES, strayEnglish } from "../i18n/testing";
import type { Lang } from "../i18n/lang";
import { serialMonitor } from "./arduinoShell";
import { consoleDevices, consoleSketch } from "./arduinoSketch";
import { createShell } from "./console";
import { simModel } from "./model";
import type { SimBoard } from "./types";

const open = (d: Design, id: string) => simModel(d, runChecks(d), id);

type Pins = { ain1: string; ain2: string; bin1: string; bin2: string; slp: string; a: string; b: string; vcc: string; gnd: string; vin?: string };

/** A board, a DRV8833, two N20 motors (A with its encoder wired to the board) and a 6 V pack. */
function car(board: string, p: Pins, packType = "aa-pack-4") {
  const b = builder();
  const mcu = b.add(board);
  const drv = b.add("drv8833");
  const left = b.add("n20-encoder-motor");
  const right = b.add("n20-encoder-motor");
  const pack = b.add(packType);
  b.wire([pack, "plus"], [drv, "vm"]);
  b.wire([pack, "minus"], [drv, "gnd"]);
  b.wire([pack, "minus"], [mcu, p.gnd]);
  if (p.vin) b.wire([pack, "plus"], [mcu, p.vin]);
  for (const [pin, to] of [["ain1", p.ain1], ["ain2", p.ain2], ["bin1", p.bin1], ["bin2", p.bin2], ["slp", p.slp]] as const) b.wire([drv, pin], [mcu, to]);
  b.wire([drv, "aout1"], [left, "m1"]);
  b.wire([drv, "aout2"], [left, "m2"]);
  b.wire([drv, "bout1"], [right, "m1"]);
  b.wire([drv, "bout2"], [right, "m2"]);
  b.wire([left, "enc_vcc"], [mcu, p.vcc]);
  b.wire([left, "enc_gnd"], [mcu, p.gnd]);
  // The right motor's encoder supply is wired too (an N20 whose ENC VCC is bare never counts as ready) but not its A and B.
  b.wire([right, "enc_vcc"], [mcu, p.vcc]);
  b.wire([right, "enc_gnd"], [mcu, p.gnd]);
  b.wire([left, "enc_a"], [mcu, p.a]);
  b.wire([left, "enc_b"], [mcu, p.b]);
  return { d: { ...b.design, name: "Car" }, mcu, drv, left, right, pack };
}

const UNO: Pins = { ain1: "d5", ain2: "d6", bin1: "d9", bin2: "d10", slp: "d4", a: "d2", b: "d7", vcc: "5v", gnd: "gnd1" };
const PICO: Pins = { ain1: "pin4", ain2: "pin5", bin1: "pin9", bin2: "pin10", slp: "pin6", a: "pin22", b: "pin24", vcc: "pin36", gnd: "pin3" }; // GP2 GP3 GP6 GP7 GP4, GP17 GP18
const PI: Pins = { ain1: "pin11", ain2: "pin13", bin1: "pin16", bin2: "pin18", slp: "pin22", a: "pin29", b: "pin31", vcc: "pin1", gnd: "pin9" }; // GPIO17 27 23 24 25, 5 6
const RDK: Pins = { ain1: "pin11", ain2: "pin13", bin1: "pin16", bin2: "pin18", slp: "pin22", a: "pin29", b: "pin31", vcc: "pin1", gnd: "pin9" };

const speeds = (b: SimBoard, ...ids: string[]) => ids.map((id) => (b.visuals().get(id) as { speed: number }).speed);

describe("the model", () => {
  it("lists the board's DRV8833, both N20 motors and the pack as simulated; channel A turns only motor A", () => {
    const { d, mcu, drv, left, right } = car("arduino-uno-r3", { ...UNO, vin: "vin" }, "aa-pack-6");
    const b = open(d, mcu);
    expect(b.devices.map((x) => [x.part.type, x.why])).toEqual([
      ["drv8833", null],
      ["n20-encoder-motor", null],
      ["n20-encoder-motor", null],
      ["aa-pack-6", null],
    ]);
    expect(b.devices.find((x) => x.part.id === drv)!.device).not.toBeNull();
    b.write("d4", { kind: "level", level: 1 }); // SLP
    b.write("d6", { kind: "level", level: 0 });
    b.write("d5", { kind: "pwm", freqHz: 490, duty: 0.5 });
    expect(speeds(b, left, right)).toEqual([0.5, 0]);
    b.write("d5", { kind: "level", level: 0 });
    b.write("d10", { kind: "level", level: 1 }); // channel B, the other way
    expect(speeds(b, left, right)).toEqual([0, -1]);
    b.write("d4", { kind: "level", level: 0 }); // asleep
    expect(speeds(b, left, right)).toEqual([0, 0]);
  });

  it("the encoder wired to the board follows the motor's turning", () => {
    const { d, mcu, left } = car("arduino-uno-r3", UNO);
    const b = open(d, mcu);
    b.write("d4", { kind: "level", level: 1 });
    b.write("d6", { kind: "level", level: 0 });
    b.write("d5", { kind: "level", level: 1 });
    b.tick(1000);
    expect(b.deviceOn("d2")!.device.encoderCount!()).toBeGreaterThan(10);
    expect(b.devices.find((x) => x.part.id === left)!.pins.map((p) => p.devicePin).sort()).toEqual(["enc_a", "enc_b"]);
  });
});

describe("Serial Monitor", () => {
  const { d, mcu } = car("arduino-uno-r3", UNO);

  it("a channel is a motor device; its encoder, being wired, is readable", () => {
    expect(consoleDevices(d, mcu)!.map((x) => [x.kind, x.name])).toEqual([
      ["motor", "motor_a"],
      ["motorEncoder", "motor_a_encoder"],
      ["motor", "motor_b"],
    ]);
    const sh = serialMonitor(open(d, mcu), d, "en")!;
    expect(sh.run("help").join("\n")).toContain("Devices: motor_a, motor_a_encoder, motor_b");
    expect(sh.run("read motor_a")).toEqual(["motor_a: nothing to read, it is an output."]);
  });

  it("motor_a 128 drives the board pins as the sketch would: PWM on AIN1, AIN2 low, SLP high from setup, and the count rises", () => {
    const b = open(d, mcu);
    const sh = serialMonitor(b, d, "en")!;
    expect(sh.run("motor_a 128")).toEqual(["motor_a: forward 50%"]);
    // the sketch raises SLP in setup(), and so does the shell when it starts
    sh.run("motor_a 255");
    expect(speeds(b, ...b.devices.filter((x) => x.part.type === "n20-encoder-motor").map((x) => x.part.id))).toEqual([1, 0]);
    sh.run("motor_a 0");
    expect(sh.run("read motor_a_encoder")).toEqual(["motor_a_encoder: count 0"]);
    sh.run("motor_a 255");
    b.tick(500);
    const n = Number(sh.run("read motor_a_encoder")[0].replace("motor_a_encoder: count ", ""));
    expect(n).toBeGreaterThan(5);
    sh.run("motor_a -255");
    b.tick(2000);
    expect(Number(sh.run("read motor_a_encoder")[0].replace("motor_a_encoder: count ", ""))).toBeLessThan(n);
    expect(sh.run("motor_a -64")).toEqual(["motor_a: reverse 25%"]);
    expect(sh.run("motor_a 0")).toEqual(["motor_a: stopped"]);
    expect(sh.run("motor_a 300")).toEqual(["motor_a: give a speed from -255 to 255"]);
    expect(sh.run("read")).toEqual([expect.stringMatching(/^motor_a_encoder: count -?\d+$/)]);
  });

  for (const lang of ["en", "zh"] as Lang[]) {
    it(`the sketch writes the two-input scheme, wakes SLP, decodes the encoder; balanced braces and ASCII code (${lang})`, () => {
      const code = consoleSketch(d, mcu, lang)!.code;
      expect(code).toContain("digitalWrite(DRV8833_SLP, HIGH);");
      expect(code).toContain("analogWrite(DRV8833_AIN1, v);");
      expect(code).toContain("analogWrite(DRV8833_AIN2, -v);");
      expect(code).toContain("digitalWrite(DRV8833_AIN2, LOW);");
      expect(code).not.toMatch(/analogWrite\(\w*(SLP)/);
      expect(code).toContain("void poll_motor_a_encoder() {");
      expect(code).toContain("poll_motor_a_encoder();");
      expect(code).not.toMatch(/Serial\.println\("/);
      const bare = code
        .split("\n")
        .map((l) => l.replace(/"(?:[^"\\]|\\.)*"/g, '""').replace(/\/\/.*$/, ""))
        .join("\n");
      const count = (ch: string) => bare.split(ch).length - 1;
      expect(count("{")).toBe(count("}"));
      expect(count("(")).toBe(count(")"));
      expect(count("[")).toBe(count("]"));
      expect(bare).toMatch(/^[\x00-\x7f]*$/);
    });
  }

  it("answers in Chinese with no stray English", () => {
    const b = open(d, mcu);
    const sh = serialMonitor(b, d, "zh")!;
    const lines = [...sh.run("motor_a 128"), ...sh.run("motor_a -255"), ...sh.run("read motor_a_encoder")];
    expect(lines[0]).toBe("motor_a: 正转 50%");
    expect(lines[1]).toBe("motor_a: 反转 100%");
    expect(lines[2]).toMatch(/^motor_a_encoder: 计数 -?\d+$/);
    for (const l of lines) expect(strayEnglish(l.replace(/motor_a(_encoder)?/, ""), PART_TEXT_NAMES)).toEqual([]);
    for (const text of [SERIAL_MONITOR.zh.comments.sleep, SERIAL_MONITOR.zh.comments.twoInput]) expect(strayEnglish(text, [...PART_TEXT_NAMES, "PWM", "SLP", "LOW", "HIGH"])).toEqual([]);
    expect(consoleSketch(d, mcu, "zh")!.code).toContain("SLP 必须为 HIGH");
  });

  it("an N20 with no encoder wires still gets its motor device and none for the encoder", () => {
    const x = car("arduino-uno-r3", UNO);
    const noEnc = { ...x.d, wires: x.d.wires.filter((w) => !["enc_a", "enc_b"].includes(w.a.pin) && !["enc_a", "enc_b"].includes(w.b.pin)) };
    expect(consoleDevices(noEnc, x.mcu)!.map((y) => y.kind)).toEqual(["motor", "motor"]);
  });
});

describe("scripted MicroPython on the Pico 2", () => {
  const { d, mcu, left, right } = car("pi-pico-2", PICO);
  it("Pin and PWM on AIN1/AIN2 turn motor A only, once SLP is high; the encoder lines step with the motor", () => {
    const b = open(d, mcu);
    const sh = createShell(b, d, "en")!;
    sh.run("from machine import Pin, PWM");
    sh.run("import time");
    sh.run("slp = Pin(4, Pin.OUT)");
    sh.run("pwm = PWM(Pin(2), freq=1000, duty_u16=32768)");
    sh.run("Pin(3, Pin.OUT).value(0)");
    expect(speeds(b, left, right)).toEqual([0, 0]); // asleep
    sh.run("slp.value(1)");
    expect(speeds(b, left, right)[0]).toBeCloseTo(0.5, 3);
    expect(speeds(b, left, right)[1]).toBe(0);
    sh.run("time.sleep(1)");
    expect(b.deviceOn("pin22")!.device.encoderCount!()).toBeGreaterThan(5);
    sh.run("pwm.duty_u16(0)");
    expect(speeds(b, left)).toEqual([0]);
    sh.run("a = Pin(17, Pin.IN)");
    expect(["0", "1"]).toContain(sh.run("a.value()")[0]);
  });
});

describe("scripted gpiozero on the Pi 5", () => {
  const { d, mcu, left, right } = car("raspberry-pi-5", PI);
  it("Motor(forward=, backward=) needs no enable; OutputDevice wakes SLP; RotaryEncoder reads the N20's A and B", () => {
    const b = open(d, mcu);
    const sh = createShell(b, d, "en")!;
    sh.run("from gpiozero import Motor, OutputDevice, RotaryEncoder");
    sh.run("import time");
    sh.run("m = Motor(forward=17, backward=27)");
    sh.run("m.forward(0.5)");
    expect(speeds(b, left, right)).toEqual([0, 0]); // SLP still low
    sh.run("slp = OutputDevice(25, initial_value=True)");
    expect(speeds(b, left, right)).toEqual([0.5, 0]);
    sh.run("r = RotaryEncoder(5, 6, max_steps=0)");
    expect(sh.run("r.steps")).toEqual(["0"]);
    sh.run("time.sleep(1)");
    expect(Number(sh.run("r.steps")[0])).toBeGreaterThan(5);
    sh.run("m.backward()");
    expect(speeds(b, left)).toEqual([-1]);
    sh.run("time.sleep(3)");
    expect(Number(sh.run("r.steps")[0])).toBeLessThan(0);
    sh.run("m.stop()");
    expect(speeds(b, left)).toEqual([0]);
  });
});

describe("scripted Hobot.GPIO on the RDK X5", () => {
  const { d, mcu, left, right } = car("rdk-x5", RDK);
  it("GPIO.output and GPIO.PWM drive the channels; SLP high wakes the driver", () => {
    const b = open(d, mcu);
    const sh = createShell(b, d, "en")!;
    sh.run("import Hobot.GPIO as GPIO");
    sh.run("GPIO.setmode(GPIO.BOARD)");
    for (const p of [11, 13, 16, 18, 22]) sh.run(`GPIO.setup(${p}, GPIO.OUT)`);
    sh.run("p = GPIO.PWM(11, 1000)");
    sh.run("p.start(50)");
    sh.run("GPIO.output(13, 0)");
    expect(speeds(b, left, right)).toEqual([0, 0]); // SLP low
    sh.run("GPIO.output(22, 1)");
    expect(speeds(b, left, right)[0]).toBeCloseTo(0.5, 3);
    sh.run("GPIO.output(16, 0)");
    sh.run("GPIO.output(18, 1)");
    expect(speeds(b, right)).toEqual([-1]);
  });
});

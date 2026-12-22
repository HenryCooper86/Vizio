// A servo behind a PCA9685 through every shell: the Serial Monitor's `servoN`
// command and the sketch it mirrors, the scripted Pythons' `servo_driver()`
// helper (Pico 2, Pi 5, RDK X5), and raw I²C register writes.

import { describe, expect, it } from "vitest";
import { runChecks } from "../checks";
import { builder } from "../checks/testing";
import type { Design } from "../design/types";
import { SERIAL_MONITOR } from "../i18n/serialMonitor";
import type { Lang } from "../i18n/lang";
import { PART_TEXT_NAMES, strayEnglish } from "../i18n/testing";
import { consoleDevices, consoleSketch } from "./arduinoSketch";
import { serialMonitor } from "./arduinoShell";
import { createShell } from "./console";
import { countsFor, ledReg, pulseUsOf, SERVO_PRESCALE } from "./devices/pca9685Math";
import { simModel } from "./model";
import type { SimBoard } from "./types";

type Rig = { board: string; power: string; gnd: string; sda: string; scl: string };
const UNO: Rig = { board: "arduino-uno-r3", power: "5v", gnd: "gnd1", sda: "a4", scl: "a5" };
const ESP32: Rig = { board: "esp32-devkitc", power: "3v3", gnd: "gnd1", sda: "gpio21", scl: "gpio22" };
const PICO: Rig = { board: "pi-pico-2", power: "pin36", gnd: "pin3", sda: "pin6", scl: "pin7" };
const PI5: Rig = { board: "raspberry-pi-5", power: "pin1", gnd: "pin6", sda: "pin3", scl: "pin5" };
const RDK: Rig = { board: "rdk-x5", power: "pin1", gnd: "pin6", sda: "pin3", scl: "pin5" };

/** A board, a PCA9685 on its I²C, an SG90 on PWM3 and another on PWM9, both on a NiMH pack; an optional servo on a board pin first. */
function rig(r: Rig, opts: { vcc?: boolean; pinServo?: string } = {}) {
  const b = builder();
  const board = b.add(r.board, r.board.startsWith("arduino") ? { usb: true } : {});
  const pack = b.add("aa-pack-4", { cells: "nimh" });
  let direct: string | null = null;
  if (opts.pinServo) {
    direct = b.add("sg90");
    const own = b.add("aa-pack-4", { cells: "nimh" });
    b.wire([direct, "signal"], [board, opts.pinServo]);
    b.wire([own, "plus"], [direct, "vplus"]);
    b.wire([own, "minus"], [direct, "gnd"]);
    b.wire([own, "minus"], [board, r.gnd]);
  }
  const driver = b.add("pca9685");
  const s3 = b.add("sg90");
  const s9 = b.add("sg90");
  if (opts.vcc !== false) b.wire([driver, "vcc"], [board, r.power]);
  b.wire([driver, "gnd"], [board, r.gnd]);
  b.wire([driver, "sda"], [board, r.sda]);
  b.wire([driver, "scl"], [board, r.scl]);
  b.wire([driver, "pwm3"], [s3, "signal"]);
  b.wire([driver, "pwm9"], [s9, "signal"]);
  for (const s of [s3, s9]) {
    b.wire([pack, "plus"], [s, "vplus"]);
    b.wire([pack, "minus"], [s, "gnd"]);
  }
  b.wire([pack, "minus"], [driver, "gnd"]);
  return { d: { ...b.design, name: "Arm" } as Design, board, driver, s3, s9, direct };
}

const model = (d: Design, id: string) => simModel(d, runChecks(d), id);
const angleOf = (m: SimBoard, id: string) => {
  const v = m.devices.find((x) => x.part.id === id)?.device?.visual(m.now());
  return v?.kind === "servo" ? v.angle : NaN;
};
/** The angle a servo shows for `counts` of high time at 50 Hz (the SG90's 1000–2000 µs). */
const angleFor = (counts: number) => Math.min(180, Math.max(0, ((pulseUsOf(counts, SERVO_PRESCALE) - 1000) / 1000) * 180));

describe("a servo behind a PCA9685 in the Serial Monitor", () => {
  for (const r of [UNO, ESP32]) {
    it(`${r.board}: is a servo device and takes the same command as one on a pin`, () => {
      const { d, board, s3, s9, direct } = rig(r, { pinServo: r === UNO ? "d9" : "gpio13" });
      expect(runChecks(d).map((w) => w.what)).toEqual([]);
      const devices = consoleDevices(d, board)!;
      expect(devices.map((x) => [x.kind, x.name, x.partId])).toEqual([
        ["servo", "servo1", direct],
        ["driverServo", "servo2", s3],
        ["driverServo", "servo3", s9],
      ]);
      expect(devices[1]).toMatchObject({ channel: 3 });
      expect(devices[2]).toMatchObject({ channel: 9 });
      const m = model(d, board);
      const sh = serialMonitor(m, d, "en")!;
      expect(sh.run("help").join("\n")).toContain("Devices: servo1, servo2, servo3");
      expect(sh.run("servo2 0")).toEqual(["servo2: 0 deg"]);
      expect(angleOf(m, s3)).toBeCloseTo(0, 0);
      expect(angleOf(m, s9)).toBe(90);
      expect(sh.run("servo3 180")).toEqual(["servo3: 180 deg"]);
      expect(angleOf(m, s9)).toBeCloseTo(180, 0);
      expect(angleOf(m, s3)).toBeCloseTo(0, 0);
      expect(sh.run("servo2 181")).toEqual([SERIAL_MONITOR.en.badValue("servo2", SERIAL_MONITOR.en.hintServo)]);
      // The pin servo is untouched by all that, and still works.
      expect(sh.run("servo1 45")).toEqual(["servo1: 45 deg"]);
      expect(angleOf(m, direct!)).toBeCloseTo(45, 0);
    });
  }

  it("the shell writes the counts the sketch's arithmetic gives, to the chip over I²C, not to the servo", () => {
    const { d, board, s3, driver } = rig(UNO);
    const m = model(d, board);
    const sh = serialMonitor(m, d, "en")!;
    const i2c = m.i2cDevice(0x40)!.i2c!;
    // setup() woke the chip: awake with auto-increment, 50 Hz.
    expect(i2c.read(1, 0x00, 0)).toEqual([0x20]);
    expect(i2c.read(1, 0xfe, 0)).toEqual([121]);
    for (const deg of [0, 1, 37, 90, 179, 180]) {
      sh.run(`servo1 ${deg}`);
      // The sketch: unsigned long us = 1000UL + deg * 1000UL / 180; off = (us * 25UL + 61) / 122.
      const us = 1000 + Math.floor((deg * 1000) / 180);
      const off = Math.floor((us * 25 + 61) / 122);
      expect(off).toBe(countsFor(us));
      expect(i2c.read(4, ledReg(3), 0)).toEqual([0, 0, off & 0xff, off >> 8]);
      expect(angleOf(m, s3)).toBeCloseTo(angleFor(off), 9);
    }
    expect(m.devices.find((x) => x.part.id === driver)?.why).toBeNull();
  });

  it("the sketch does it in plain Wire code, no library: wake at 50 Hz in setup(), the channel's counts in pcaServo()", () => {
    const { d, board } = rig(UNO);
    const code = consoleSketch(d, board, "en")!.code;
    expect(code).toContain("#include <Wire.h>");
    expect(code).not.toMatch(/Adafruit_PWMServoDriver|PCA9685\.h|<Servo\.h>/);
    for (const needle of [
      "Wire.begin();",
      "pcaWrite(0x00, 0x30);",
      "pcaWrite(0xFE, 121);",
      "pcaWrite(0x00, 0x20);",
      "void pcaWrite(uint8_t reg, uint8_t value) {",
      "  Wire.beginTransmission(0x40);",
      "void pcaServo(uint8_t channel, int deg) {",
      "  unsigned long us = 1000UL + (unsigned long)deg * 1000UL / 180;",
      "  uint16_t off = (uint16_t)((us * 25UL + 61) / 122);",
      "  Wire.write(0x06 + 4 * channel);",
      "  pcaServo(3, arg.toInt());",
      "  pcaServo(9, arg.toInt());",
      'Serial.println(String() + F("servo1: ") + String(arg.toInt()) + F(" deg"));',
    ])
      expect(code).toContain(needle);
    expect(code.match(/void pcaServo\(/g)).toHaveLength(1);
    expect(code.match(/pcaWrite\(0xFE/g)).toHaveLength(1);
    // The setup lines come in that order: asleep, PRE_SCALE, awake.
    expect(code.indexOf("pcaWrite(0x00, 0x30);")).toBeLessThan(code.indexOf("pcaWrite(0xFE, 121);"));
    expect(code.indexOf("pcaWrite(0xFE, 121);")).toBeLessThan(code.indexOf("pcaWrite(0x00, 0x20);"));
    // SDA and SCL belong to the driver, not to bare pin reads.
    expect(code).not.toMatch(/pinA4|pinA5/);
  });

  it("has balanced braces and parentheses, and ASCII outside strings and comments, in both languages", () => {
    for (const r of [UNO, ESP32]) {
      const { d, board } = rig(r, { pinServo: r === UNO ? "d9" : "gpio13" });
      for (const lang of ["en", "zh"] as Lang[]) {
        const bare = consoleSketch(d, board, lang)!
          .code.split("\n")
          .map((l) => l.replace(/"(?:[^"\\]|\\.)*"/g, '""').replace(/\/\/.*$/, ""))
          .join("\n");
        const count = (ch: string) => bare.split(ch).length - 1;
        expect(count("{")).toBe(count("}"));
        expect(count("(")).toBe(count(")"));
        expect(bare).toMatch(/^[\x00-\x7f]*$/);
      }
    }
  });

  it("with the driver's VCC unwired the servo still has its command, and the shell notes why nothing moves", () => {
    const { d, board, s3, driver } = rig(UNO, { vcc: false });
    const devices = consoleDevices(d, board)!;
    expect(devices.map((x) => x.kind)).toEqual(["driverServo", "driverServo"]);
    const m = model(d, board);
    expect(m.devices.find((x) => x.part.id === s3)?.why?.status).toBe("via-driver");
    const out = serialMonitor(m, d, "en")!.run("servo1 90");
    const what = runChecks(d).find((w) => w.parts.includes(driver))?.what ?? null;
    const name = d.parts.find((p) => p.id === driver)!.name;
    expect(out).toEqual(["servo1: 90 deg", SERIAL_MONITOR.en.notSimulated("servo1", SERIAL_MONITOR.en.whyViaDriver(name, what))]);
    expect(out[1]).toMatch(/^ℹ note: servo1 isn't simulated: it is driven through PCA9685 16-channel servo driver, /);
  });

  it("speaks Chinese, with no stray English", () => {
    const { d, board } = rig(UNO, { vcc: false });
    const m = simModel(d, runChecks(d, "zh"), board);
    const out = serialMonitor(m, d, "zh")!.run("servo1 90");
    expect(out[0]).toBe("servo1: 90 度");
    expect(out[1]).toMatch(/^ℹ 注意：servo1 没有被模拟：它经过 PCA9685/);
    expect(strayEnglish(out[1].replace("servo1", ""), PART_TEXT_NAMES)).toEqual([]);
    const zh = SERIAL_MONITOR.zh;
    expect(strayEnglish(zh.whyViaDriver("PCA9685", null), PART_TEXT_NAMES)).toEqual([]);
    for (const text of [zh.comments.servoDriver, zh.comments.servoDriverPulse]) expect(strayEnglish(text, PART_TEXT_NAMES)).toEqual([]);
    const code = consoleSketch(d, board, "zh")!.code;
    expect(code).toContain("// PCA9685 地址 0x40：先让芯片睡眠");
  });
});

describe("servo_driver() in the scripted Python REPLs", () => {
  for (const [name, r] of [["Pico 2 (MicroPython)", PICO], ["Pi 5 (gpiozero and smbus2)", PI5], ["RDK X5 (Hobot.GPIO)", RDK]] as const) {
    it(`${name}: servo_driver(channel, angle) moves the servo on that output, and its source is shown`, () => {
      const { d, board, s3, s9 } = rig(r);
      expect(runChecks(d).map((w) => w.what)).toEqual([]);
      const m = model(d, board);
      const sh = createShell(m, d, "en")!;
      expect(sh.run("servo_driver(3, 0)")).toEqual([]);
      expect(angleOf(m, s3)).toBeCloseTo(angleFor(countsFor(1000)), 9);
      expect(angleOf(m, s9)).toBe(90);
      expect(sh.run("servo_driver(9, 135.5)")).toEqual([]);
      expect(angleOf(m, s9)).toBeCloseTo(angleFor(countsFor(1000 + (135.5 * 1000) / 180)), 9);
      expect(angleOf(m, s3)).toBeCloseTo(0, 0);
      expect(sh.run("servo_driver(16, 90)").join("\n")).toContain("ValueError: channel is 0 to 15 and angle 0 to 180");
      expect(sh.run("servo_driver(3, 181)").join("\n")).toContain("ValueError: channel is 0 to 15 and angle 0 to 180");
      expect(sh.run("help()").join("\n")).toContain("servo_driver()");
      expect(sh.code).toContain("def servo_driver(channel, angle):");
      expect(sh.code).toContain("off = int(us * 25 / 122 + 0.5)");
      expect(sh.code).toMatch(/0x40, 0xFE/);
      // Chinese too.
      const zh = createShell(m, d, "zh")!;
      expect(zh.run("servo_driver(3, 180)")).toEqual([]);
      expect(angleOf(m, s3)).toBeCloseTo(180, 0);
    });
  }

  it("the three variants share one body: the same steps, only the I2C calls differ", () => {
    const codes = [PICO, PI5, RDK].map((r) => {
      const { d, board } = rig(r);
      return createShell(model(d, board), d, "en")!.code;
    });
    const body = (c: string) =>
      c
        .slice(c.indexOf("def servo_driver"))
        .split("\n")
        .filter((l) => /^\s+(us|off) = /.test(l))
        .map((l) => l.trim());
    expect(body(codes[0])).toHaveLength(2);
    expect(body(codes[1])).toEqual(body(codes[0]));
    expect(body(codes[2])).toEqual(body(codes[0]));
  });

  it("raw I²C reaches the chip too: machine.I2C on the Pico, smbus2 on the Pi", () => {
    {
      const { d, board, s3 } = rig(PICO);
      const m = model(d, board);
      const sh = createShell(m, d, "en")!;
      expect(sh.run("i2c.scan()")).toEqual(["[64]"]);
      expect(sh.run("i2c.writeto_mem(0x40, 0x00, bytes([0x30]))")).toEqual([]);
      expect(sh.run("i2c.writeto_mem(0x40, 0xFE, bytes([121]))")).toEqual([]);
      expect(sh.run("i2c.writeto_mem(0x40, 0x00, bytes([0x20]))")).toEqual([]);
      expect(sh.run("i2c.readfrom_mem(0x40, 0xFE, 1)")).toEqual(["b'y'"]);
      // ON 0, OFF 410 (0x19A): 2000 µs.
      expect(sh.run("i2c.writeto_mem(0x40, 0x12, bytes([0, 0, 0x9A, 0x01]))")).toEqual([]);
      expect(angleOf(m, s3)).toBeCloseTo(angleFor(410), 9);
      expect(angleOf(m, s3)).toBeGreaterThan(179);
    }
    {
      const { d, board, s9 } = rig(PI5);
      const m = model(d, board);
      const sh = createShell(m, d, "en")!;
      for (const line of [
        "from smbus2 import SMBus",
        "bus = SMBus(1)",
        "bus.write_byte_data(0x40, 0x00, 0x30)",
        "bus.write_byte_data(0x40, 0xFE, 121)",
        "bus.write_byte_data(0x40, 0x00, 0x20)",
        "bus.write_i2c_block_data(0x40, 0x2A, [0, 0, 205, 0])",
      ])
        expect(sh.run(line), line).toEqual([]);
      expect(sh.run("bus.read_byte_data(0x40, 0x00)")).toEqual(["32"]);
      expect(angleOf(m, s9)).toBeCloseTo(angleFor(205), 9);
      expect(angleOf(m, s9)).toBeLessThan(1);
    }
  });
});

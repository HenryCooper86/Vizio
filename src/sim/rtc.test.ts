// The DS3231 through every shell: the Serial Monitor and the sketch it mirrors,
// and the scripted Python REPLs of the Pico 2, the Pi 5 and the RDK boards.

import { describe, expect, it } from "vitest";
import { runChecks } from "../checks";
import { builder } from "../checks/testing";
import type { Design } from "../design/types";
import type { Lang } from "../i18n/lang";
import { SERIAL_MONITOR } from "../i18n/serialMonitor";
import { PART_TEXT_NAMES, strayEnglish } from "../i18n/testing";
import { consoleDevices, consoleSketch } from "./arduinoSketch";
import { serialMonitor } from "./arduinoShell";
import { createShell } from "./console";
import { simModel } from "./model";

function onUno() {
  const b = builder();
  const uno = b.add("arduino-uno-r3");
  const rtc = b.add("ds3231");
  b.wire([rtc, "vin"], [uno, "5v"]);
  b.wire([rtc, "gnd"], [uno, "gnd3"]);
  b.wire([rtc, "sda"], [uno, "a4"]);
  b.wire([rtc, "scl"], [uno, "a5"]);
  return { d: { ...b.design, name: "Clock" }, uno, rtc };
}
function onPico() {
  const b = builder();
  const pico = b.add("pi-pico-2");
  const rtc = b.add("ds3231");
  b.wire([rtc, "vin"], [pico, "pin36"]);
  b.wire([rtc, "gnd"], [pico, "pin3"]);
  b.wire([rtc, "sda"], [pico, "pin6"]); // GP4
  b.wire([rtc, "scl"], [pico, "pin7"]); // GP5
  return { d: { ...b.design, name: "Clock" }, board: pico, rtc };
}
function onPi() {
  const b = builder();
  const pi = b.add("raspberry-pi-5");
  const rtc = b.add("ds3231");
  b.wire([rtc, "vin"], [pi, "pin17"]);
  b.wire([rtc, "gnd"], [pi, "pin14"]);
  b.wire([rtc, "sda"], [pi, "pin3"]); // GPIO2
  b.wire([rtc, "scl"], [pi, "pin5"]); // GPIO3
  return { d: { ...b.design, name: "Clock" }, board: pi, rtc };
}
function onRdk() {
  const b = builder();
  const rdk = b.add("rdk-x5");
  const rtc = b.add("ds3231");
  b.wire([rtc, "vin"], [rdk, "pin1"]);
  b.wire([rtc, "gnd"], [rdk, "pin6"]);
  b.wire([rtc, "sda"], [rdk, "pin3"]);
  b.wire([rtc, "scl"], [rdk, "pin5"]);
  return { d: { ...b.design, name: "Clock" }, board: rdk, rtc };
}

const board = (d: Design, id: string) => simModel(d, runChecks(d), id);

describe("DS3231 in the Serial Monitor", () => {
  it("is a clock to read and a setclock to write: read clock prints the date and time, and it counts", () => {
    const { d, uno, rtc } = onUno();
    const devices = consoleDevices(d, uno)!;
    expect(devices.map((x) => [x.kind, x.name])).toEqual([["clock", "clock"], ["clockSet", "setclock"]]);
    expect(devices.every((x) => x.partId === rtc)).toBe(true);
    const b = board(d, uno);
    expect(b.devices[0].why).toBeNull();
    const shell = serialMonitor(b, d, "en")!;
    expect(shell.run("read clock")).toEqual(["clock: 2000-01-01 00:00:00"]);
    expect(shell.run("setclock 2026-11-23 14:05:09")).toEqual(["setclock: set to 2026-11-23 14:05:09"]);
    expect(shell.run("read clock")).toEqual(["clock: 2026-11-23 14:05:09"]);
    b.tick(61_000);
    expect(shell.run("clock")).toEqual(["clock: 2026-11-23 14:06:10"]);
    expect(shell.run("help").join("\n")).toContain("setclock 2026-11-23 14:05:09");
    expect(b.visuals().get(rtc)).toEqual({ kind: "clock", text: "2026-11-23 14:06:10" });
  });

  it("refuses a date and time that is not real, and leaves the clock as it was", () => {
    const { d, uno } = onUno();
    const shell = serialMonitor(board(d, uno), d, "en")!;
    shell.run("setclock 2026-11-23 14:05:09");
    for (const bad of ["", "tomorrow", "2026-02-30 10:00:00", "2026-11-23 25:00:00", "2101-01-01 00:00:00"]) {
      const out = shell.run(`setclock ${bad}`.trim());
      expect(out[0], bad).toContain("YYYY-MM-DD HH:MM:SS");
    }
    expect(shell.run("read clock")).toEqual(["clock: 2026-11-23 14:05:09"]);
  });

  it("the sketch does the real thing in plain Wire code with BCD, keeping its strings in flash", () => {
    const { d, uno } = onUno();
    const code = consoleSketch(d, uno, "en")!.code;
    expect(code).toContain("#include <Wire.h>");
    expect(code).not.toMatch(/RTClib|#include <DS3231/);
    for (const needle of [
      "void read_clock() {",
      "Wire.beginTransmission(0x68);",
      "Wire.requestFrom((uint8_t)0x68, (uint8_t)7, (uint8_t)true) != 7",
      "int fromBcd(int v) {",
      "int toBcd(int v) {",
      "(hr & 0x40)",
      "(mo & 0x80) ? 100 : 0",
      'if (name == "setclock") {',
      "Wire.write(toBcd(sec));",
      'Serial.println(String() + F("clock: ") + String(text));',
      'Serial.println(String() + F("setclock: set to ") + String(arg));',
    ])
      expect(code, needle).toContain(needle);
    expect(code).not.toMatch(/Serial\.println\("/);
  });

  it("has balanced braces, ASCII outside strings and comments, and Chinese without stray English", () => {
    const { d, uno } = onUno();
    for (const lang of ["en", "zh"] as Lang[]) {
      const bare = consoleSketch(d, uno, lang)!
        .code.split("\n")
        .map((l) => l.replace(/"(?:[^"\\]|\\.)*"/g, '""').replace(/'(?:[^'\\]|\\.)'/g, "''").replace(/\/\/.*$/, ""))
        .join("\n");
      const count = (ch: string) => bare.split(ch).length - 1;
      expect(count("{")).toBe(count("}"));
      expect(count("(")).toBe(count(")"));
      expect(bare).toMatch(/^[\x00-\x7f]*$/);
    }
    const shell = serialMonitor(board(d, uno), d, "zh")!;
    expect(shell.run("setclock 2026-11-23 14:05:09")[0]).toBe("setclock: 已设为 2026-11-23 14:05:09");
    expect(shell.run("read clock")[0]).toBe("clock: 2026-11-23 14:05:09");
    expect(consoleSketch(d, uno, "zh")!.code).toContain("DS3231 地址 0x68");
    const extra = [...PART_TEXT_NAMES, "setclock", "clock", "read", "BCD", "YYYY", "MM", "DD", "HH", "SS", "DS3231"];
    for (const text of [SERIAL_MONITOR.zh.comments.clock, SERIAL_MONITOR.zh.comments.clockSet, SERIAL_MONITOR.zh.hintClock, SERIAL_MONITOR.zh.helpClock])
      expect(strayEnglish(text, extra), text).toEqual([]);
  });
});

describe("rtc_time() and rtc_set() in the scripted Python REPLs", () => {
  for (const [name, make] of [["Pico 2 (MicroPython)", onPico], ["Pi 5 (gpiozero and smbus2)", onPi], ["RDK X5 (Hobot.GPIO)", onRdk]] as const) {
    it(`${name}: rtc_set sets the clock, rtc_time reads it, and the helper source is shown`, () => {
      const { d, board: id, rtc } = make();
      const b = board(d, id);
      expect(b.devices.find((x) => x.part.id === rtc)?.why).toBeNull();
      const shell = createShell(b, d, "en")!;
      expect(shell.run("rtc_time()")[0]).toContain("2000-01-01 00:00:00");
      shell.run("rtc_set(2026, 11, 23, 14, 5, 9)");
      expect(shell.run("rtc_time()")[0]).toContain("2026-11-23 14:05:09");
      b.tick(3000);
      expect(shell.run("rtc_time()")[0]).toContain("2026-11-23 14:05:12");
      expect(b.i2cDevice(0x68)!.i2c!.read(7, 0, b.now())[3]).toBe(2); // the weekday it worked out: Monday
      expect(shell.run("help()").join("\n")).toContain("rtc_time()");
      expect(shell.code).toContain("def rtc_time():");
      expect(shell.code).toContain("def rtc_set(year, month, day, hour, minute, second):");
      const zh = createShell(b, d, "zh")!;
      expect(zh.run("rtc_time()")[0]).toContain("2026-11-23 14:05:12");
    });
  }

  it("the smbus helpers read the registers as a block and write them as one", () => {
    for (const make of [onPi, onRdk]) {
      const { d, board: id } = make();
      const code = createShell(board(d, id), d, "en")!.code!;
      expect(code).toContain("bus.read_i2c_block_data(0x68, 0x00, 7)");
      expect(code).toContain("bus.write_i2c_block_data(0x68, 0x00, regs)");
    }
  });
});

describe("DS3231 beside another part at 0x68", () => {
  it("neither is simulated while they share the address; with the IMU's AD0 high both answer (R218)", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const rtc = b.add("ds3231");
    const imu = b.add("mpu6050-gy521");
    for (const part of [rtc, imu]) {
      b.wire([part, part === rtc ? "vin" : "vcc"], [uno, "5v"]);
      b.wire([part, "gnd"], [uno, "gnd3"]);
      b.wire([part, "sda"], [uno, "a4"]);
      b.wire([part, "scl"], [uno, "a5"]);
    }
    const d = { ...b.design, name: "Two at 0x68" };
    const m = board(d, uno);
    expect(m.i2cScan()).toEqual([]);
    for (const x of m.devices) expect(x.why).not.toBeNull();
    b.wire([imu, "ad0"], [uno, "3v3"]);
    const free = board({ ...b.design, name: "Two addresses" }, uno);
    expect(free.i2cScan()).toEqual([0x68, 0x69]);
    expect(free.devices.map((x) => x.why)).toEqual([null, null]);
  });
});

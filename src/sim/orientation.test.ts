// The BNO085 through the shells: the Serial Monitor and the sketch it mirrors,
// and the scripted Python REPL of the Pico 2.

import { describe, expect, it } from "vitest";
import { runChecks } from "../checks";
import { builder } from "../checks/testing";
import type { Design } from "../design/types";
import { CONSOLE } from "../i18n/console";
import { SERIAL_MONITOR } from "../i18n/serialMonitor";
import { PART_TEXT_NAMES, strayEnglish } from "../i18n/testing";
import { consoleDevices, consoleSketch } from "./arduinoSketch";
import { serialMonitor } from "./arduinoShell";
import { createShell } from "./console";
import { simModel } from "./model";

function onUno() {
  const b = builder();
  const uno = b.add("arduino-uno-r3");
  const s = b.add("bno085");
  b.wire([s, "vin"], [uno, "5v"]);
  b.wire([s, "gnd"], [uno, "gnd3"]);
  b.wire([s, "sda"], [uno, "a4"]);
  b.wire([s, "scl"], [uno, "a5"]);
  return { d: { ...b.design, name: "Head" }, uno, s };
}
function onPico() {
  const b = builder();
  const pico = b.add("pi-pico-2");
  const s = b.add("bno085");
  b.wire([s, "vin"], [pico, "pin36"]);
  b.wire([s, "gnd"], [pico, "pin3"]);
  b.wire([s, "sda"], [pico, "pin6"]); // GP4
  b.wire([s, "scl"], [pico, "pin7"]); // GP5
  return { d: { ...b.design, name: "Head" }, board: pico, s };
}
function onPi() {
  const b = builder();
  const pi = b.add("raspberry-pi-5");
  const s = b.add("bno085");
  b.wire([s, "vin"], [pi, "pin17"]);
  b.wire([s, "gnd"], [pi, "pin14"]);
  b.wire([s, "sda"], [pi, "pin3"]); // GPIO2
  b.wire([s, "scl"], [pi, "pin5"]); // GPIO3
  return { d: { ...b.design, name: "Head" }, board: pi, s };
}
function onRdk() {
  const b = builder();
  const rdk = b.add("rdk-x5");
  const s = b.add("bno085");
  b.wire([s, "vin"], [rdk, "pin1"]);
  b.wire([s, "gnd"], [rdk, "pin6"]);
  b.wire([s, "sda"], [rdk, "pin3"]);
  b.wire([s, "scl"], [rdk, "pin5"]);
  return { d: { ...b.design, name: "Head" }, board: rdk, s };
}
const board = (d: Design, id: string) => simModel(d, runChecks(d), id);

describe("BNO085 in the Serial Monitor", () => {
  it("is an orientation device: read prints yaw, pitch and roll, and follows the knobs", () => {
    const { d, uno, s } = onUno();
    const devices = consoleDevices(d, uno)!;
    expect(devices.map((x) => [x.kind, x.name])).toEqual([["orientation", "orientation"]]);
    expect(devices[0].partId).toBe(s);
    const b = board(d, uno);
    expect(b.devices[0].why).toBeNull();
    const shell = serialMonitor(b, d, "en")!;
    const read = () => /^orientation: yaw (-?[\d.]+) deg, pitch (-?[\d.]+) deg, roll (-?[\d.]+) deg$/.exec(shell.run("read orientation")[0])!;
    expect(Number(read()[1])).toBeCloseTo(0, 0);
    const dev = b.devices[0].device!;
    dev.setScene("yaw", -90);
    dev.setScene("pitch", 30);
    dev.setScene("roll", 60);
    const r = read();
    expect([Number(r[1]), Number(r[2]), Number(r[3])]).toEqual([-90, 30, 60]);
    expect(shell.run("help").join("\n")).toContain("orientation");
  });

  it("the sketch speaks SHTP in plain Wire code, keeping its strings in flash", () => {
    const { d, uno } = onUno();
    const code = consoleSketch(d, uno, "en")!.code;
    expect(code).toContain("#include <Wire.h>");
    expect(code).not.toMatch(/#include <Adafruit/);
    for (const needle of [
      "void read_orientation() {",
      "const uint8_t setFeature[21] = {21, 0, 2, 0, 0xFD, 0x05,",
      "uint8_t addr = 0x4a;",
      "addr = 0x4b;",
      "Wire.requestFrom(addr, (uint8_t)4)",
      "/ 16384.0",
      "atan2(",
      'Serial.println(String() + F("orientation: yaw ")',
    ])
      expect(code).toContain(needle);
    expect(code).not.toMatch(/Serial\.println\("/);
  });

  it("has balanced braces and Chinese without stray English", () => {
    const { d, uno } = onUno();
    for (const lang of ["en", "zh"] as const) {
      const bare = consoleSketch(d, uno, lang)!
        .code.split("\n")
        .map((l) => l.replace(/"(?:[^"\\]|\\.)*"/g, '""').replace(/\/\/.*$/, ""))
        .join("\n");
      const count = (ch: string) => bare.split(ch).length - 1;
      expect(count("{")).toBe(count("}"));
      expect(count("(")).toBe(count(")"));
      expect(bare).toMatch(/^[\x00-\x7f]*$/);
    }
    expect(serialMonitor(board(d, uno), d, "zh")!.run("read orientation")[0]).toMatch(/^orientation: 偏航 /);
    expect(strayEnglish(SERIAL_MONITOR.zh.comments.orientation, [...PART_TEXT_NAMES, "BNO085", "SHTP", "DI", "Set Feature", "Q14", "Adafruit_BNO08x", "xFB"])).toEqual([]);
    expect(CONSOLE.en.knob.yaw).toBe("Yaw");
    expect(CONSOLE.zh.knob.yaw).toBe("偏航");
  });
});

describe("orientation() in the Pico's scripted REPL", () => {
  it("returns (yaw, pitch, roll) from the knobs, and the helper source is shown", () => {
    const { d, board: id, s } = onPico();
    const b = board(d, id);
    expect(b.devices.find((x) => x.part.id === s)?.why).toBeNull();
    const shell = createShell(b, d, "en")!;
    const o = () => shell.run("orientation()")[0];
    expect(o()).toBe("(0.0, 0.0, 0.0)");
    const dev = b.devices.find((x) => x.part.id === s)!.device!;
    dev.setScene("yaw", 120);
    dev.setScene("pitch", -45);
    dev.setScene("roll", 10);
    expect(o()).toBe("(120.0, -45.0, 10.0)");
    expect(shell.run("help()").join("\n")).toContain("orientation()");
    expect(shell.code).toContain("def orientation():");
    expect(shell.code).toContain("0xFD");
    expect(shell.code).toContain("/ 16384");
    expect(createShell(b, d, "zh")!.run("orientation()")[0]).toBe("(120.0, -45.0, 10.0)");
  });
});

describe("orientation() on the Linux boards", () => {
  for (const [name, make] of [["Pi 5 (gpiozero and smbus2)", onPi], ["RDK X5 (Hobot.GPIO)", onRdk]] as const) {
    it(`${name}: returns the knobs' angles; the helper reads with i2c_rdwr, as the chip takes no register byte`, () => {
      const { d, board: id, s } = make();
      const b = board(d, id);
      expect(b.devices.find((x) => x.part.id === s)?.why).toBeNull();
      const shell = createShell(b, d, "en")!;
      b.devices.find((x) => x.part.id === s)!.device!.setScene("yaw", -30);
      expect(shell.run("orientation()")[0]).toBe("(-30.0, 0.0, 0.0)");
      expect(shell.run("help()").join("\n")).toContain("orientation()");
      expect(shell.code).toContain("def orientation():");
      expect(shell.code).toContain("from smbus2 import SMBus, i2c_msg");
      expect(shell.code).not.toContain("from smbus2 import SMBus\n");
      expect(shell.code).toContain("bus.i2c_rdwr(");
      expect(shell.code).not.toContain("read_i2c_block_data");
    });
  }
});

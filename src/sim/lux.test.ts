// The BH1750 through every shell: the Serial Monitor and the sketch it mirrors,
// and the scripted Python REPLs of the Pico 2, the Pi 5 and the RDK boards.

import { describe, expect, it } from "vitest";
import { runChecks } from "../checks";
import { builder } from "../checks/testing";
import type { Design } from "../design/types";
import { CONSOLE } from "../i18n/console";
import type { Lang } from "../i18n/lang";
import { SERIAL_MONITOR } from "../i18n/serialMonitor";
import { PART_TEXT_NAMES, strayEnglish } from "../i18n/testing";
import { consoleDevices, consoleSketch } from "./arduinoSketch";
import { serialMonitor } from "./arduinoShell";
import { createShell } from "./console";
import { simModel } from "./model";

function onUno(addrHigh = false) {
  const b = builder();
  const uno = b.add("arduino-uno-r3");
  const ls = b.add("bh1750");
  b.wire([ls, "vcc"], [uno, "5v"]);
  b.wire([ls, "gnd"], [uno, "gnd3"]);
  b.wire([ls, "sda"], [uno, "a4"]);
  b.wire([ls, "scl"], [uno, "a5"]);
  if (addrHigh) {
    b.wire([ls, "addr"], [uno, "5v"]);
  }
  return { d: { ...b.design, name: "Light" }, uno, ls };
}
function onPico() {
  const b = builder();
  const pico = b.add("pi-pico-2");
  const ls = b.add("bh1750");
  b.wire([ls, "vcc"], [pico, "pin36"]);
  b.wire([ls, "gnd"], [pico, "pin3"]);
  b.wire([ls, "sda"], [pico, "pin6"]); // GP4
  b.wire([ls, "scl"], [pico, "pin7"]); // GP5
  return { d: { ...b.design, name: "Light" }, board: pico, ls };
}
function onPi() {
  const b = builder();
  const pi = b.add("raspberry-pi-5");
  const ls = b.add("bh1750");
  b.wire([ls, "vcc"], [pi, "pin17"]);
  b.wire([ls, "gnd"], [pi, "pin14"]);
  b.wire([ls, "sda"], [pi, "pin3"]); // GPIO2
  b.wire([ls, "scl"], [pi, "pin5"]); // GPIO3
  return { d: { ...b.design, name: "Light" }, board: pi, ls };
}
function onRdk() {
  const b = builder();
  const rdk = b.add("rdk-x5");
  const ls = b.add("bh1750");
  b.wire([ls, "vcc"], [rdk, "pin1"]);
  b.wire([ls, "gnd"], [rdk, "pin6"]);
  b.wire([ls, "sda"], [rdk, "pin3"]);
  b.wire([ls, "scl"], [rdk, "pin5"]);
  return { d: { ...b.design, name: "Light" }, board: rdk, ls };
}

const board = (d: Design, id: string) => simModel(d, runChecks(d), id);

describe("BH1750 in the Serial Monitor", () => {
  it("is a lux device: read prints the light in lux, and follows the knob", () => {
    const { d, uno, ls } = onUno();
    const devices = consoleDevices(d, uno)!;
    expect(devices.map((x) => [x.kind, x.name])).toEqual([["lux", "lux"]]);
    expect(devices[0].partId).toBe(ls);
    const b = board(d, uno);
    expect(b.devices[0].why).toBeNull();
    const shell = serialMonitor(b, d, "en")!;
    const read = () => /^lux: ([\d.]+) lx$/.exec(shell.run("read lux")[0])!;
    expect(Math.abs(Number(read()[1]) - 300)).toBeLessThan(1);
    b.devices[0].device!.setScene("illuminance", 1500);
    expect(Math.abs(Number(read()[1]) - 1500)).toBeLessThan(1);
    expect(shell.run("help").join("\n")).toContain("lux");
  });

  it("ADDR to ground (or open) is 0x23, and on the module's own VCC it is 0x5C (R218)", () => {
    const { d, uno } = onUno(true);
    const b = board(d, uno);
    expect(b.devices.find((x) => x.part.type === "bh1750")?.why).toBeNull();
    expect(b.i2cDevice(0x5c)).toBeTruthy();
    expect(b.i2cDevice(0x23)).toBeNull();
    const low = onUno();
    const lowB = board(low.d, low.uno);
    expect(lowB.i2cDevice(0x23)).toBeTruthy();
    const code = consoleSketch(low.d, low.uno, "en")!.code;
    expect(code).toContain("uint8_t addr = 0x23;");
    expect(code).toContain("addr = 0x5c;"); // the sketch also tries the other address
  });

  it("the sketch does the real thing in plain Wire code, keeping its strings in flash", () => {
    const { d, uno } = onUno();
    const code = consoleSketch(d, uno, "en")!.code;
    expect(code).toContain("#include <Wire.h>");
    expect(code).not.toMatch(/BH1750\.h|hp_BH1750/);
    for (const needle of [
      "void read_lux() {",
      "Wire.write(0x10);",
      "delay(180);",
      "Wire.requestFrom(addr, (uint8_t)2, (uint8_t)true)",
      "float lux = ((hi << 8) | lo) / 1.2;",
      'Serial.println(String() + F("lux: ") + String(lux, 1) + F(" lx"));',
    ])
      expect(code).toContain(needle);
    expect(code).not.toMatch(/pinA4|pinA5/);
    expect(code).not.toMatch(/Serial\.println\("/);
  });

  it("has balanced braces, ASCII outside strings and comments, and Chinese without stray English", () => {
    const { d, uno } = onUno();
    for (const lang of ["en", "zh"] as Lang[]) {
      const bare = consoleSketch(d, uno, lang)!
        .code.split("\n")
        .map((l) => l.replace(/"(?:[^"\\]|\\.)*"/g, '""').replace(/\/\/.*$/, ""))
        .join("\n");
      const count = (ch: string) => bare.split(ch).length - 1;
      expect(count("{")).toBe(count("}"));
      expect(count("(")).toBe(count(")"));
      expect(bare).toMatch(/^[\x00-\x7f]*$/);
    }
    const out = serialMonitor(board(d, uno), d, "zh")!.run("read lux")[0];
    expect(out).toMatch(/^lux: \d+\.\d lx$/);
    expect(consoleSketch(d, uno, "zh")!.code).toContain("BH1750 地址 0x23");
    expect(strayEnglish(SERIAL_MONITOR.zh.comments.lux, [...PART_TEXT_NAMES, "lux", "lx", "ADDR", "VCC", "ROHM"])).toEqual([]);
  });
});

describe("BH1750 scene knob text", () => {
  it("has English and Chinese labels and the lx unit", () => {
    expect(CONSOLE.en.knob.illuminance).toBe("Light level");
    expect(CONSOLE.zh.knob.illuminance).toBe("光照度");
    expect(CONSOLE.en.unit.lx).toBe("lx");
    expect(CONSOLE.zh.unit.lx).toBe("lx");
    expect(strayEnglish(CONSOLE.zh.knob.illuminance)).toEqual([]);
  });
});

describe("lux() in the scripted Python REPLs", () => {
  for (const [name, make] of [["Pico 2 (MicroPython)", onPico], ["Pi 5 (gpiozero and smbus2)", onPi], ["RDK X5 (Hobot.GPIO)", onRdk]] as const) {
    it(`${name}: lux() returns the knob's light in lux and the helper source is shown`, () => {
      const { d, board: id, ls } = make();
      const b = board(d, id);
      expect(b.devices.find((x) => x.part.id === ls)?.why).toBeNull();
      const shell = createShell(b, d, "en")!;
      const lux = () => Number(shell.run("lux()")[0]);
      expect(Math.abs(lux() - 300)).toBeLessThan(1);
      b.devices.find((x) => x.part.id === ls)!.device!.setScene("illuminance", 2500);
      expect(Math.abs(lux() - 2500)).toBeLessThan(1);
      expect(shell.run("help()").join("\n")).toContain("lux()");
      expect(shell.code).toContain("def lux():");
      expect(shell.code).toContain("/ 1.2");
      expect(shell.code).toContain("0x5C");
      const zh = createShell(b, d, "zh")!;
      expect(Math.abs(Number(zh.run("lux()")[0]) - 2500)).toBeLessThan(1);
    });
  }

  it("the smbus helpers send the opcode with write_byte, as smbus2 does", () => {
    for (const make of [onPi, onRdk]) {
      const { d, board: id } = make();
      const code = createShell(board(d, id), d, "en")!.code!;
      expect(code).toContain("bus.write_byte(addr, 0x10)");
      expect(code).toContain("bus.read_i2c_block_data(addr, 0x10, 2)");
    }
  });
});

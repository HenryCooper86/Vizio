// The BME280 through every shell: the Serial Monitor and the sketch it mirrors,
// and the scripted Python REPLs of the Pico 2, the Pi 5 and the RDK boards.

import { describe, expect, it } from "vitest";
import { runChecks } from "../checks";
import { builder } from "../checks/testing";
import type { Design } from "../design/types";
import { SERIAL_MONITOR } from "../i18n/serialMonitor";
import type { Lang } from "../i18n/lang";
import { CONSOLE } from "../i18n/console";
import { PART_TEXT_NAMES, strayEnglish } from "../i18n/testing";
import { consoleDevices, consoleSketch } from "./arduinoSketch";
import { serialMonitor } from "./arduinoShell";
import { createShell } from "./console";
import { TRIMMING, compensate, rawFor } from "./devices/bme280Math";
import { simModel } from "./model";

function onUno(sdoLow = false) {
  const b = builder();
  const uno = b.add("arduino-uno-r3");
  const wx = b.add("bme280");
  b.wire([wx, "vin"], [uno, "5v"]);
  b.wire([wx, "gnd"], [uno, "gnd3"]);
  b.wire([wx, "sdi"], [uno, "a4"]);
  b.wire([wx, "sck"], [uno, "a5"]);
  if (sdoLow) b.wire([wx, "sdo"], [uno, "gnd3"]);
  return { d: { ...b.design, name: "Weather" }, uno, wx };
}
function onPico() {
  const b = builder();
  const pico = b.add("pi-pico-2");
  const wx = b.add("bme280");
  b.wire([wx, "vin"], [pico, "pin36"]);
  b.wire([wx, "gnd"], [pico, "pin3"]);
  b.wire([wx, "sdi"], [pico, "pin6"]); // GP4
  b.wire([wx, "sck"], [pico, "pin7"]); // GP5
  return { d: { ...b.design, name: "Weather" }, board: pico, wx };
}
function onPi() {
  const b = builder();
  const pi = b.add("raspberry-pi-5");
  const wx = b.add("bme280");
  b.wire([wx, "vin"], [pi, "pin17"]);
  b.wire([wx, "gnd"], [pi, "pin14"]);
  b.wire([wx, "sdi"], [pi, "pin3"]); // GPIO2
  b.wire([wx, "sck"], [pi, "pin5"]); // GPIO3
  return { d: { ...b.design, name: "Weather" }, board: pi, wx };
}
function onRdk() {
  const b = builder();
  const rdk = b.add("rdk-x5");
  const wx = b.add("bme280");
  b.wire([wx, "vin"], [rdk, "pin1"]);
  b.wire([wx, "gnd"], [rdk, "pin6"]);
  b.wire([wx, "sdi"], [rdk, "pin3"]);
  b.wire([wx, "sck"], [rdk, "pin5"]);
  return { d: { ...b.design, name: "Weather" }, board: rdk, wx };
}

const board = (d: Design, id: string) => simModel(d, runChecks(d), id);

describe("BME280 in the Serial Monitor", () => {
  it("is a climate device: read prints temperature, humidity and pressure", () => {
    const { d, uno, wx } = onUno();
    const devices = consoleDevices(d, uno)!;
    expect(devices.map((x) => [x.kind, x.name])).toEqual([["climate", "climate"]]);
    expect(devices[0].partId).toBe(wx);
    const b = board(d, uno);
    expect(b.devices[0].why).toBeNull();
    const shell = serialMonitor(b, d, "en")!;
    expect(shell.run("help").join("\n")).toContain("climate");
    const out = shell.run("read climate");
    expect(out).toHaveLength(1);
    expect(out[0]).toMatch(/^climate: (?:21\.9|22\.\d) C, humidity 4\d\.\d %, pressure 101[23]\.\d hPa$/);
    // The very same line comes from read with no name.
    expect(shell.run("read")).toEqual(out.length ? [expect.stringMatching(/^climate: /)] : []);
  });

  it("follows the scene knobs, over the whole range", () => {
    const { d, uno, wx } = onUno();
    const b = board(d, uno);
    const shell = serialMonitor(b, d, "en")!;
    const dev = b.devices.find((x) => x.part.id === wx)!.device!;
    for (const [c, h, p] of [[-40, 0, 300], [85, 100, 1100], [10, 90, 880]] as const) {
      dev.setScene("temperature", c);
      dev.setScene("humidity", h);
      dev.setScene("pressure", p);
      const line = shell.run("read climate")[0];
      const m = /^climate: (-?[\d.]+) C, humidity ([\d.]+) %, pressure ([\d.]+) hPa$/.exec(line)!;
      expect(m).not.toBeNull();
      expect(Math.abs(Number(m[1]) - c)).toBeLessThan(0.2);
      expect(Math.abs(Number(m[2]) - h)).toBeLessThan(0.6);
      expect(Math.abs(Number(m[3]) - p)).toBeLessThan(0.2);
    }
  });

  it("SDO to ground moves the chip to 0x76; the sketch and the shell both fall back to it", () => {
    const { d, uno } = onUno(true);
    const b = board(d, uno);
    expect(b.i2cDevice(0x77)).toBeFalsy();
    expect(b.i2cDevice(0x76)).toBeTruthy();
    expect(serialMonitor(b, d, "en")!.run("read climate")[0]).toMatch(/^climate: 2\d\.\d C/);
    const code = consoleSketch(d, uno, "en")!.code;
    expect(code).toContain("uint8_t addr = 0x77;");
    expect(code).toContain("addr = 0x76;");
  });

  it("the shell's line is what the sketch's arithmetic gives for the raw bytes the chip sent", () => {
    const { d, uno, wx } = onUno();
    const b = board(d, uno);
    const shell = serialMonitor(b, d, "en")!;
    const dev = b.devices.find((x) => x.part.id === wx)!.device!;
    // Replay the sketch by hand: the calibration, a forced measurement, the 8 data bytes.
    const i2c = dev.i2c!;
    const lo = i2c.read(26, 0x88, 0);
    const hi = i2c.read(7, 0xe1, 0);
    i2c.write([0xf2, 0x01], 1);
    i2c.write([0xf4, 0x25], 1);
    const raw = i2c.read(8, 0xf7, 1);
    const u16 = (i: number) => lo[i] | (lo[i + 1] << 8);
    const s16 = (i: number) => (u16(i) << 16) >> 16;
    const s8 = (v: number) => (v << 24) >> 24;
    const T = [u16(0), s16(2), s16(4)];
    const P = [u16(6), s16(8), s16(10), s16(12), s16(14), s16(16), s16(18), s16(20), s16(22)];
    const H = [lo[25], (hi[1] << 8) | hi[0], hi[2], (s8(hi[3]) * 16) | (hi[4] & 15), (s8(hi[5]) * 16) | (hi[4] >> 4), s8(hi[6])];
    const H2 = (((hi[1] << 8) | hi[0]) << 16) >> 16;
    const adcP = (raw[0] << 12) | (raw[1] << 4) | (raw[2] >> 4);
    const adcT = (raw[3] << 12) | (raw[4] << 4) | (raw[5] >> 4);
    const adcH = (raw[6] << 8) | raw[7];
    // The sketch's lines, as written in C.
    let v1 = (adcT / 16384.0 - T[0] / 1024.0) * T[1];
    let v2 = (adcT / 131072.0 - T[0] / 8192.0) * (adcT / 131072.0 - T[0] / 8192.0) * T[2];
    const tFine = Math.trunc(v1 + v2);
    const celsius = (v1 + v2) / 5120.0;
    v1 = tFine / 2.0 - 64000.0;
    v2 = (v1 * v1 * P[5]) / 32768.0;
    v2 = v2 + v1 * P[4] * 2.0;
    v2 = v2 / 4.0 + P[3] * 65536.0;
    v1 = ((P[2] * v1 * v1) / 524288.0 + P[1] * v1) / 524288.0;
    v1 = (1.0 + v1 / 32768.0) * P[0];
    let pa = 1048576.0 - adcP;
    pa = ((pa - v2 / 4096.0) * 6250.0) / v1;
    v1 = (P[8] * pa * pa) / 2147483648.0;
    v2 = (pa * P[7]) / 32768.0;
    pa = pa + (v1 + v2 + P[6]) / 16.0;
    let h = tFine - 76800.0;
    h = (adcH - (H[3] * 64.0 + (H[4] / 16384.0) * h)) * ((H2 / 65536.0) * (1.0 + ((H[5] / 67108864.0) * h) * (1.0 + (H[2] / 67108864.0) * h)));
    h = h * (1.0 - (H[0] * h) / 524288.0);
    h = Math.min(100, Math.max(0, h));
    expect(compensate(TRIMMING, adcT, adcP, adcH).celsius).toBeCloseTo(celsius, 9);
    // The device in the shell is in sleep again after the forced write, so a normal read re-measures:
    // the line has the same shape and, with the same noise-free knobs, agrees to the printed decimal within noise.
    const line = shell.run("read climate")[0];
    const t = SERIAL_MONITOR.en.climate("climate", "x", "y", "z");
    expect(t).toBe("climate: x C, humidity y %, pressure z hPa");
    const m = /^climate: (-?[\d.]+) C, humidity ([\d.]+) %, pressure ([\d.]+) hPa$/.exec(line)!;
    expect(Math.abs(Number(m[1]) - celsius)).toBeLessThan(0.15);
    expect(Math.abs(Number(m[2]) - h)).toBeLessThan(0.6);
    expect(Math.abs(Number(m[3]) - pa / 100)).toBeLessThan(0.15);
  });

  it("the sketch does the real thing in plain Wire code, no library", () => {
    const { d, uno } = onUno();
    const code = consoleSketch(d, uno, "en")!.code;
    expect(code).toContain("#include <Wire.h>");
    expect(code).not.toMatch(/Adafruit_BME280|BME280\.h/);
    for (const needle of [
      "void read_climate() {",
      "bmeRead(addr, 0x88, lo, 26)",
      "bmeRead(addr, 0xE1, hi, 7)",
      "Wire.write(0xF2);",
      "Wire.write(0x25);",
      "bmeRead(addr, 0xF7, raw, 8)",
      "double celsius = (v1 + v2) / 5120.0;",
      "String(celsius, 1)",
      'Serial.println(String() + F("climate: ") + String(celsius, 1) + F(" C, humidity ") + String(h, 1) + F(" %, pressure ") + String(pa / 100.0, 1) + F(" hPa"));',
    ])
      expect(code).toContain(needle);
    expect(code.match(/bool bmeRead\(/g)).toHaveLength(1);
    // The SDI and SCK pins belong to the device, not to bare pin reads.
    expect(code).not.toMatch(/pinA4|pinA5/);
  });

  it("has balanced braces and parentheses, and ASCII outside strings and comments, in both languages", () => {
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
  });

  it("the Chinese sketch and shell speak Chinese, with no stray English", () => {
    const { d, uno } = onUno();
    const b = board(d, uno);
    const shell = serialMonitor(b, d, "zh")!;
    const out = shell.run("read climate")[0];
    expect(out).toMatch(/^climate: 温度 (?:21\.9|22\.\d) °C，湿度 4\d\.\d%，气压 101[23]\.\d hPa$/);
    expect(strayEnglish(out.replace("climate", ""))).toEqual([]);
    const code = consoleSketch(d, uno, "zh")!.code;
    expect(code).toContain("BME280：先读出校准参数");
    for (const text of [SERIAL_MONITOR.zh.comments.climate, SERIAL_MONITOR.zh.comments.climateCompensate]) expect(strayEnglish(text, PART_TEXT_NAMES)).toEqual([]);
  });
});

describe("BME280 scene knob text", () => {
  it("has English and Chinese labels and units for temperature, humidity and pressure", () => {
    for (const lang of ["en", "zh"] as Lang[]) {
      const m = CONSOLE[lang];
      for (const k of [m.knob.temperature, m.knob.humidity, m.knob.pressure]) expect(k.length).toBeGreaterThan(0);
      expect(m.unit.degC).toBe("°C");
      expect(m.unit.hPa).toBe("hPa");
    }
    expect(CONSOLE.en.knob).toMatchObject({ temperature: "Temperature", humidity: "Humidity", pressure: "Pressure" });
    expect(CONSOLE.zh.knob).toMatchObject({ temperature: "温度", humidity: "湿度", pressure: "气压" });
    for (const s of Object.values(CONSOLE.zh.knob)) expect(strayEnglish(s)).toEqual([]);
    expect(strayEnglish(CONSOLE.zh.unit.hPa)).toEqual([]);
  });
});

describe("climate() in the scripted Python REPLs", () => {
  const parse = (line: string) => {
    const m = /^\((-?[\d.]+), ([\d.]+), ([\d.]+)\)$/.exec(line);
    expect(m, line).not.toBeNull();
    return m!.slice(1).map(Number);
  };
  const near = (got: number[], want: number[]) => {
    expect(Math.abs(got[0] - want[0])).toBeLessThan(0.15);
    expect(Math.abs(got[1] - want[1])).toBeLessThan(0.6);
    expect(Math.abs(got[2] - want[2])).toBeLessThan(0.15);
  };

  for (const [name, make] of [["Pico 2 (MicroPython)", onPico], ["Pi 5 (gpiozero and smbus2)", onPi], ["RDK X5 (Hobot.GPIO)", onRdk]] as const) {
    it(`${name}: climate() returns a tuple of the knobs' readings and the helper source is shown`, () => {
      const { d, board: id, wx } = make();
      const b = board(d, id);
      expect(b.devices.find((x) => x.part.id === wx)?.why).toBeNull();
      const shell = createShell(b, d, "en")!;
      near(parse(shell.run("climate()")[0]), [22, 45, 1013]);
      const dev = b.devices.find((x) => x.part.id === wx)!.device!;
      dev.setScene("temperature", -5);
      dev.setScene("humidity", 80);
      dev.setScene("pressure", 940);
      near(parse(shell.run("climate()")[0]), [-5, 80, 940]);
      expect(shell.run("help()").join("\n")).toContain("climate()");
      expect(shell.code).toContain("def climate():");
      expect(shell.code).toContain("celsius = (v1 + v2) / 5120");
      expect(shell.code).toContain("0xF7");
      // Chinese too.
      const zh = createShell(b, d, "zh")!;
      near(parse(zh.run("climate()")[0]), [-5, 80, 940]);
    });
  }

  it("the three variants share the same compensation lines", () => {
    const codes = [onPico, onPi, onRdk].map((make) => {
      const { d, board: id } = make();
      return createShell(board(d, id), d, "en")!.code!;
    });
    const maths = (c: string) => c.slice(c.indexOf("T1, T2, T3")).split("\n").filter((l) => l.trim() && !l.startsWith("def ")).slice(0, 31).map((l) => l.trim());
    expect(maths(codes[1])).toEqual(maths(codes[0]));
    expect(maths(codes[2])).toEqual(maths(codes[0]));
  });
});

describe("rawFor", () => {
  it("is consistent with compensate at the defaults", () => {
    const raw = rawFor(TRIMMING, 22, 1013, 45);
    const c = compensate(TRIMMING, raw.adcT, raw.adcP, raw.adcH);
    expect(c.celsius).toBeCloseTo(22, 2);
    expect(c.pa / 100).toBeCloseTo(1013, 2);
    expect(c.humidity).toBeCloseTo(45, 1);
  });
});

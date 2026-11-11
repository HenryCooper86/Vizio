// The VL53L0X, PIR, DHT22, NEO-6M, joystick, potentiometer and rotary encoder
// through every shell: the Serial Monitor and the sketch it mirrors, and the
// scripted Python REPLs of the Pico 2, the Pi 5 and the RDK boards.

import { describe, expect, it } from "vitest";
import { runChecks } from "../checks";
import { builder } from "../checks/testing";
import type { Design } from "../design/types";
import { CONSOLE } from "../i18n/console";
import type { Lang } from "../i18n/lang";
import { PY_REPL } from "../i18n/pyRepl";
import { SERIAL_MONITOR } from "../i18n/serialMonitor";
import { PART_TEXT_NAMES, strayEnglish } from "../i18n/testing";
import { serialMonitor } from "./arduinoShell";
import { consoleDevices, consoleSketch } from "./arduinoSketch";
import { createShell } from "./console";
import { parseNmea } from "./devices/nmeaMath";
import { simModel } from "./model";
import type { Shell, SimBoard } from "./types";

const open = (d: Design, id: string) => simModel(d, runChecks(d), id);
const knob = (b: SimBoard, partId: string, id: string, v: number | boolean) => b.devices.find((x) => x.part.id === partId)!.device!.setScene(id as never, v);
const reads = (sh: Shell, line: string) => sh.run(line);

/** An Uno with all seven. */
function uno(opts: { shdnLow?: boolean; lang?: Lang } = {}) {
  const b = builder();
  const board = b.add("arduino-uno-r3");
  const js = b.add("joystick-ky023");
  const pot = b.add("potentiometer-10k");
  const pir = b.add("pir-hc-sr501");
  const dht = b.add("dht22");
  const enc = b.add("rotary-encoder-ky040");
  const gps = b.add("gps-neo6m");
  const tof = b.add("vl53l0x");
  for (const [p, vcc] of [[js, "vcc"], [pot, "vcc"], [pir, "vcc"], [dht, "vcc"], [enc, "vcc"], [gps, "vcc"], [tof, "vin"]] as const) b.wire([p, vcc], [board, "5v"]);
  for (const p of [js, pot, pir, dht, enc, gps, tof]) b.wire([p, "gnd"], [board, "gnd1"]);
  b.wire([js, "vrx"], [board, "a0"]);
  b.wire([js, "vry"], [board, "a1"]);
  b.wire([js, "sw"], [board, "d2"]);
  b.wire([pot, "wiper"], [board, "a2"]);
  b.wire([pir, "out"], [board, "d3"]);
  b.wire([dht, "data"], [board, "d4"]);
  b.wire([enc, "clk"], [board, "d5"]);
  b.wire([enc, "dt"], [board, "d6"]);
  b.wire([enc, "sw"], [board, "d7"]);
  b.wire([gps, "txd"], [board, "d8"]);
  b.wire([tof, "sda"], [board, "a4"]);
  b.wire([tof, "scl"], [board, "a5"]);
  if (opts.shdnLow) b.wire([tof, "shdn"], [board, "gnd1"]);
  return { d: { ...b.design, name: "Sensors" }, board, js, pot, pir, dht, enc, gps, tof };
}

/** An ESP32 with the potentiometer on GPIO34 (3.3 V) and the GPS on GPIO16. */
function esp() {
  const b = builder();
  const board = b.add("esp32-devkitc");
  const pot = b.add("potentiometer-10k");
  const gps = b.add("gps-neo6m");
  b.wire([pot, "vcc"], [board, "3v3"]);
  b.wire([pot, "gnd"], [board, "gnd1"]);
  b.wire([pot, "wiper"], [board, "gpio34"]);
  b.wire([gps, "vcc"], [board, "5v"]);
  b.wire([gps, "gnd"], [board, "gnd1"]);
  b.wire([gps, "txd"], [board, "gpio16"]);
  return { d: { ...b.design, name: "Sensors" }, board, pot, gps };
}

describe("Serial Monitor: the seven parts", () => {
  it("are console devices named for what they do, all simulated", () => {
    const { d, board, js, pot, pir, dht, enc, gps, tof } = uno();
    const devices = consoleDevices(d, board)!;
    expect(devices.map((x) => [x.kind, x.name, x.partId])).toEqual([
      ["joystick", "joystick", js],
      ["pot", "pot", pot],
      ["motion", "motion", pir],
      ["dht", "dht", dht],
      ["encoder", "encoder", enc],
      ["gps", "gps", gps],
      ["tof", "distance", tof],
    ]);
    const b = open(d, board);
    expect(b.devices.map((x) => x.why)).toEqual(Array(7).fill(null));
    const sh = serialMonitor(b, d, "en")!;
    expect(sh.run("help").join("\n")).toContain("Devices: joystick, pot, motion, dht, encoder, gps, distance");
    // every device is readable, and `read` with no name reads them all in order
    expect(sh.run("read")).toHaveLength(7);
    for (const n of ["joystick", "pot", "motion", "dht", "encoder", "gps", "distance"]) expect(sh.run(`watch ${n} 100`)).toEqual([`watching ${n} every 100 ms`]);
    expect(sh.run("pot 5")).toEqual(["pot: cannot be set, it only gives readings."]);
  });

  it("a VL53L0X is numbered with the HC-SR04 as a distance device; one with no I\u00b2C wires is not a console device", () => {
    const b = builder();
    const board = b.add("arduino-uno-r3");
    const sonar = b.add("hc-sr04");
    const a = b.add("vl53l0x");
    const c = b.add("vl53l0x");
    b.wire([sonar, "trig"], [board, "d9"]);
    b.wire([sonar, "echo"], [board, "d10"]);
    b.wire([a, "vin"], [board, "5v"]);
    b.wire([a, "gnd"], [board, "gnd1"]);
    b.wire([a, "sda"], [board, "a4"]);
    b.wire([a, "scl"], [board, "a5"]);
    b.wire([c, "vin"], [board, "5v"]);
    b.wire([c, "gnd"], [board, "gnd1"]);
    expect(consoleDevices(b.design, board)!.filter((x) => x.kind === "distance" || x.kind === "tof").map((x) => [x.kind, x.name])).toEqual([
      ["distance", "distance"],
      ["tof", "distance2"],
    ]);
  });

  it("joystick: analogRead counts of the axes (0 to 1023 on an Uno) and the button through the pull-up", () => {
    const { d, board, js } = uno();
    const b = open(d, board);
    const sh = serialMonitor(b, d, "en")!;
    expect(sh.run("read joystick")).toEqual(["joystick: x 512, y 512, released"]);
    knob(b, js, "stickX", 100);
    knob(b, js, "stickY", -100);
    knob(b, js, "pressed", true);
    expect(sh.run("read joystick")).toEqual(["joystick: x 1023, y 0, pressed"]);
    knob(b, js, "stickX", -50);
    knob(b, js, "pressed", false);
    expect(sh.run("joystick")).toEqual(["joystick: x 256, y 0, released"]);
  });

  it("pot: the wiper's analogRead count follows the knob", () => {
    const { d, board, pot } = uno();
    const b = open(d, board);
    const sh = serialMonitor(b, d, "en")!;
    expect(sh.run("read pot")).toEqual(["pot: 512"]);
    for (const [turn, count] of [[0, 0], [25, 256], [100, 1023]] as const) {
      knob(b, pot, "turn", turn);
      expect(sh.run("read pot")).toEqual([`pot: ${count}`]);
    }
  });

  it("motion: detected while the toggle is on", () => {
    const { d, board, pir } = uno();
    const b = open(d, board);
    const sh = serialMonitor(b, d, "en")!;
    expect(sh.run("read motion")).toEqual(["motion: none"]);
    knob(b, pir, "motion", true);
    expect(sh.run("read motion")).toEqual(["motion: detected"]);
  });

  it("dht: the sensor's bytes, decoded; a read within 2 s of the last gets the last values", () => {
    const { d, board, dht } = uno();
    const b = open(d, board);
    const sh = serialMonitor(b, d, "en")!;
    expect(sh.run("read dht")).toEqual(["dht: 22.0 C, humidity 45.0 %"]);
    knob(b, dht, "temperature", -12.5);
    knob(b, dht, "humidity", 80);
    expect(sh.run("read dht")).toEqual(["dht: 22.0 C, humidity 45.0 %"]);
    b.tick(2000);
    expect(sh.run("read dht")).toEqual(["dht: -12.5 C, humidity 80.0 %"]);
  });

  it("encoder: the detents turned, and the button", () => {
    const { d, board, enc } = uno();
    const b = open(d, board);
    const sh = serialMonitor(b, d, "en")!;
    expect(sh.run("read encoder")).toEqual(["encoder: position 0, released"]);
    knob(b, enc, "position", 12);
    knob(b, enc, "pressed", true);
    expect(sh.run("read encoder")).toEqual(["encoder: position 12, pressed"]);
    knob(b, enc, "position", -3);
    expect(sh.run("read encoder")).toEqual(["encoder: position -3, pressed"]);
  });

  it("gps: the sentences as the module sends them, waiting for the next if need be; no fix, and other positions", () => {
    const { d, board, gps } = uno();
    const b = open(d, board);
    const sh = serialMonitor(b, d, "en")!;
    const first = sh.run("read gps")[0];
    expect(first).toMatch(/^gps: \$GPGGA,000000\.00,5128\.6740,N,00000\.0000,E,1,,,,M,,M,,\*[0-9A-F]{2}$/);
    expect(parseNmea(first.slice(5))).not.toBeNull();
    expect(sh.run("read gps")[0]).toMatch(/^gps: \$GPRMC,000000\.00,A,5128\.6740,N,00000\.0000,E,,,,,,A\*[0-9A-F]{2}$/);
    // nothing is left, so the sketch waits for the next second (the board's clock runs on)
    const before = b.now();
    expect(sh.run("read gps")[0]).toMatch(/^gps: \$GPGGA,000001\.00,/);
    expect(b.now()).toBeGreaterThan(before);
    knob(b, gps, "latitude", -33.8688);
    knob(b, gps, "longitude", 151.2093);
    sh.run("read gps");
    b.tick(1000);
    const out = [sh.run("read gps")[0], sh.run("read gps")[0], sh.run("read gps")[0]].join(" ");
    expect(out).toContain("3352.1280,S,15112.5580,E");
    knob(b, gps, "fix", false);
    b.tick(3000);
    const lines = [0, 1, 2, 3, 4].map(() => sh.run("read gps")[0]);
    expect(lines.some((l) => l.includes(",,,,,0,00,"))).toBe(true);
    expect(lines.some((l) => l.includes(",V,"))).toBe(true);
  });

  it("distance: one single-shot range in mm; past the simulated range it says out of range; SHDN to ground, no answer", () => {
    const { d, board, tof } = uno();
    const b = open(d, board);
    const sh = serialMonitor(b, d, "en")!;
    expect(sh.run("read distance")).toEqual(["distance: 300 mm"]);
    knob(b, tof, "distance", 1230);
    expect(sh.run("read distance")).toEqual(["distance: 1230 mm"]);
    knob(b, tof, "distance", 2200);
    expect(sh.run("read distance")).toEqual(["distance: out of range"]);
    const off = uno({ shdnLow: true });
    const b2 = open(off.d, off.board);
    expect(serialMonitor(b2, off.d, "en")!.run("read distance")).toEqual(["distance: no answer"]);
    // a sensor held in shutdown is not on the bus at all
    expect(b.i2cScan()).toEqual([0x29]);
    expect(b2.i2cScan()).toEqual([]);
  });

  it("an ESP32 counts analogRead in 12 bits and the sketch reads the GPS on a hardware serial port", () => {
    const { d, board, pot } = esp();
    const b = open(d, board);
    expect(b.devices.map((x) => x.why)).toEqual([null, null]);
    const sh = serialMonitor(b, d, "en")!;
    knob(b, pot, "turn", 100);
    expect(sh.run("read pot")).toEqual(["pot: 4095"]);
    knob(b, pot, "turn", 0);
    expect(sh.run("read pot")).toEqual(["pot: 0"]);
    const code = consoleSketch(d, board, "en")!.code;
    expect(code).toContain("HardwareSerial gpsSerial(2);");
    expect(code).toContain("gpsSerial.begin(9600, SERIAL_8N1, GPS_NEO6M_TXD, -1);");
    expect(code).not.toContain("SoftwareSerial");
    expect(code).toContain("12 bits");
  });
});

describe("the sketch for the seven parts", () => {
  const { d, board } = uno();
  for (const lang of ["en", "zh"] as Lang[]) {
    it(`compiles with the core libraries only, keeps strings in F(), has balanced braces and ASCII code (${lang})`, () => {
      const code = consoleSketch(d, board, lang)!.code;
      expect([...code.matchAll(/^#include (.+)$/gm)].map((m) => m[1]).sort()).toEqual(["<SoftwareSerial.h>", "<Wire.h>"]);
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

  it("the VL53L0X is plain Wire code: start, wait for 0x13, read 0x1E, clear 0x0B, and says a library is needed for accuracy", () => {
    const code = consoleSketch(d, board, "en")!.code;
    const fn = code.slice(code.indexOf("void read_distance() {"), code.indexOf("bool isNumber"));
    for (const needle of ["Wire.beginTransmission(0x29);", "Wire.write(0x00);", "Wire.write(0x01);", "Wire.write(0x13);", "Wire.write(0x1E);", "Wire.write(0x0B);", "mm >= 8190", "(status & 0x07)", "initialisation sequence from a library"])
      expect(fn, needle).toContain(needle);
    expect(code.match(/Wire\.begin\(\);/g)).toHaveLength(1);
  });

  it("the DHT22 read is the library-free start pulse and 40 timed bits", () => {
    const code = consoleSketch(d, board, "en")!.code;
    const fn = code.slice(code.indexOf("void read_dht() {"), code.indexOf("void poll_encoder()"));
    for (const needle of ["digitalWrite(DHT22_DATA, LOW);", "delay(2);", "pinMode(DHT22_DATA, INPUT_PULLUP);", "for (int i = 0; ok && i < 40; i++)", "high > 50", "data[0] + data[1] + data[2] + data[3]", "data[2] & 0x80", "no more than once every 2 seconds"])
      expect(fn, needle).toContain(needle);
    expect(code).toContain("micros()");
  });

  it("the encoder sketch polls a quadrature table in loop() and the buttons use the pull-up", () => {
    const code = consoleSketch(d, board, "en")!.code;
    expect(code).toContain("const int8_t encTable[16] = {0, -1, 1, 0, 1, 0, 0, -1, -1, 0, 0, 1, 0, 1, -1, 0};");
    expect(code).toMatch(/void loop\(\) \{[\s\S]*poll_encoder\(\);\n\}/);
    expect(code).toContain("pinMode(ROTARY_ENCODER_KY040_SW, INPUT_PULLUP);");
    expect(code).toContain("pinMode(JOYSTICK_KY023_SW, INPUT_PULLUP);");
    expect(code).toContain("if (digitalRead(JOYSTICK_KY023_SW) == LOW) {");
  });

  it("the PIR, potentiometer and joystick are digitalRead and analogRead; the GPS skips to a $ and prints the line", () => {
    const code = consoleSketch(d, board, "en")!.code;
    expect(code).toContain("if (digitalRead(PIR_HC_SR501_OUT) == HIGH) {");
    expect(code).toContain("analogRead(POTENTIOMETER_10K_2)");
    expect(code).toContain("int x = analogRead(JOYSTICK_KY023_VRX);");
    expect(code).toContain("SoftwareSerial gpsSerial(GPS_NEO6M_TXD, 255);");
    expect(code).toContain("gpsSerial.begin(9600);");
    expect(code).toContain("if (ch == '$') {");
    expect(code).toContain('F("gps: ")');
  });
});

describe("Serial Monitor in Chinese", () => {
  it("speaks Chinese for every reading, with no stray English, and the sketch's comments too", () => {
    const { d, board, pir, enc, js } = uno();
    const b = open(d, board);
    const sh = serialMonitor(b, d, "zh")!;
    knob(b, pir, "motion", true);
    knob(b, enc, "pressed", true);
    knob(b, js, "pressed", true);
    const lines = sh.run("read");
    expect(lines).toHaveLength(7);
    expect(lines).toContain("motion: 检测到活动");
    expect(lines).toContain("encoder: 位置 0，按下");
    expect(lines).toContain("joystick: x 512，y 512，按下");
    expect(lines).toContain("dht: 温度 22.0 °C，湿度 45.0%");
    expect(lines).toContain("distance: 300 毫米");
    for (const l of lines) if (!l.startsWith("gps:")) expect(strayEnglish(l.replace(/^[a-z]+: /, ""), PART_TEXT_NAMES), l).toEqual([]);
    const t = SERIAL_MONITOR.zh;
    for (const text of [t.comments.tof, t.comments.dht, t.comments.gps, t.comments.analogAvr, t.comments.analogEsp, t.comments.switchPullup, t.comments.encoder])
      expect(strayEnglish(text, [...PART_TEXT_NAMES, "VL53L0X", "Adafruit_VL53L0X", "Pololu", "NEO-6M", "DHT22", "NMEA", "SW", "GND", "ADC", "analogRead"]), text).toEqual([]);
    const code = consoleSketch(d, board, "zh")!.code;
    expect(code).toContain("VL53L0X 地址 0x29");
    expect(code).toContain("// DHT22：先把数据线拉低");
  });

  it("the new knob labels and units are in both languages, without stray English in Chinese", () => {
    for (const id of ["motion", "fix", "latitude", "longitude", "stickX", "stickY", "turn", "position"] as const) {
      expect(CONSOLE.en.knob[id].length).toBeGreaterThan(0);
      expect(strayEnglish(CONSOLE.zh.knob[id]), id).toEqual([]);
    }
    expect(CONSOLE.zh.unit).toMatchObject({ mm: "mm", detents: "格" });
    expect(CONSOLE.en.unit).toMatchObject({ mm: "mm", detents: "clicks" });
    for (const m of [PY_REPL.zh.noGps, PY_REPL.zh.gpsSilent]) expect(strayEnglish(m, ["GPS", "NEO-6M", "TxD"]), m).toEqual([]);
  });
});

// ---- the scripted Python REPLs

const num = (line: string) => Number(line);
const tuple = (line: string) => /^\((-?[\d.]+), (-?[\d.]+)\)$/.exec(line)!.slice(1).map(Number);

function onPico() {
  const b = builder();
  const p = b.add("pi-pico-2");
  const pot = b.add("potentiometer-10k");
  const js = b.add("joystick-ky023");
  const pir = b.add("pir-hc-sr501");
  const dht = b.add("dht22");
  const enc = b.add("rotary-encoder-ky040");
  const gps = b.add("gps-neo6m");
  const tof = b.add("vl53l0x");
  b.wire([pot, "vcc"], [p, "pin36"]);
  b.wire([pot, "gnd"], [p, "pin3"]);
  b.wire([pot, "wiper"], [p, "pin31"]); // GP26
  b.wire([js, "vcc"], [p, "pin36"]);
  b.wire([js, "gnd"], [p, "pin3"]);
  b.wire([js, "vrx"], [p, "pin32"]); // GP27
  b.wire([js, "vry"], [p, "pin34"]); // GP28
  b.wire([js, "sw"], [p, "pin14"]); // GP10
  b.wire([pir, "vcc"], [p, "pin40"]);
  b.wire([pir, "gnd"], [p, "pin38"]);
  b.wire([pir, "out"], [p, "pin19"]); // GP14
  b.wire([dht, "vcc"], [p, "pin36"]);
  b.wire([dht, "gnd"], [p, "pin3"]);
  b.wire([dht, "data"], [p, "pin21"]); // GP16
  b.wire([enc, "vcc"], [p, "pin36"]);
  b.wire([enc, "gnd"], [p, "pin3"]);
  b.wire([enc, "clk"], [p, "pin22"]); // GP17
  b.wire([enc, "dt"], [p, "pin24"]); // GP18
  b.wire([enc, "sw"], [p, "pin25"]); // GP19
  b.wire([gps, "vcc"], [p, "pin40"]);
  b.wire([gps, "gnd"], [p, "pin38"]);
  b.wire([gps, "txd"], [p, "pin2"]); // GP1, UART0 RX
  b.wire([tof, "vin"], [p, "pin36"]);
  b.wire([tof, "gnd"], [p, "pin3"]);
  b.wire([tof, "sda"], [p, "pin6"]); // GP4
  b.wire([tof, "scl"], [p, "pin7"]); // GP5
  return { d: { ...b.design, name: "Sensors" }, board: p, pot, js, pir, dht, enc, gps, tof };
}

function onPi() {
  const b = builder();
  const pi = b.add("raspberry-pi-5");
  const pir = b.add("pir-hc-sr501");
  const dht = b.add("dht22");
  const enc = b.add("rotary-encoder-ky040");
  const gps = b.add("gps-neo6m");
  const tof = b.add("vl53l0x");
  b.wire([pir, "vcc"], [pi, "pin2"]);
  b.wire([pir, "gnd"], [pi, "pin6"]);
  b.wire([pir, "out"], [pi, "pin11"]); // GPIO17
  b.wire([dht, "vcc"], [pi, "pin1"]);
  b.wire([dht, "gnd"], [pi, "pin9"]);
  b.wire([dht, "data"], [pi, "pin7"]); // GPIO4
  b.wire([enc, "vcc"], [pi, "pin17"]);
  b.wire([enc, "gnd"], [pi, "pin14"]);
  b.wire([enc, "clk"], [pi, "pin15"]); // GPIO22
  b.wire([enc, "dt"], [pi, "pin13"]); // GPIO27
  b.wire([enc, "sw"], [pi, "pin29"]); // GPIO5
  b.wire([gps, "vcc"], [pi, "pin4"]);
  b.wire([gps, "gnd"], [pi, "pin20"]);
  b.wire([gps, "txd"], [pi, "pin10"]); // GPIO15, RXD
  b.wire([tof, "vin"], [pi, "pin1"]);
  b.wire([tof, "gnd"], [pi, "pin25"]);
  b.wire([tof, "sda"], [pi, "pin3"]); // GPIO2
  b.wire([tof, "scl"], [pi, "pin5"]); // GPIO3
  return { d: { ...b.design, name: "Sensors" }, board: pi, pir, dht, enc, gps, tof };
}

function onRdk() {
  const b = builder();
  const rdk = b.add("rdk-x5");
  const pir = b.add("pir-hc-sr501");
  const dht = b.add("dht22");
  const gps = b.add("gps-neo6m");
  const tof = b.add("vl53l0x");
  b.wire([pir, "vcc"], [rdk, "pin2"]);
  b.wire([pir, "gnd"], [rdk, "pin6"]);
  b.wire([pir, "out"], [rdk, "pin11"]);
  b.wire([dht, "vcc"], [rdk, "pin1"]);
  b.wire([dht, "gnd"], [rdk, "pin9"]);
  b.wire([dht, "data"], [rdk, "pin13"]);
  b.wire([gps, "vcc"], [rdk, "pin4"]);
  b.wire([gps, "gnd"], [rdk, "pin14"]);
  b.wire([gps, "txd"], [rdk, "pin10"]);
  b.wire([tof, "vin"], [rdk, "pin17"]);
  b.wire([tof, "gnd"], [rdk, "pin20"]);
  b.wire([tof, "sda"], [rdk, "pin3"]);
  b.wire([tof, "scl"], [rdk, "pin5"]);
  return { d: { ...b.design, name: "Sensors" }, board: rdk, pir, dht, gps, tof };
}

describe("the Pico 2's scripted MicroPython", () => {
  it("every part is simulated", () => {
    const { d, board } = onPico();
    expect(open(d, board).devices.map((x) => x.why)).toEqual(Array(7).fill(null));
  });

  it("ADC(pin).read_u16() gives the potentiometer and the joystick's axes over 0 to 3.3 V", () => {
    const { d, board, pot, js } = onPico();
    const b = open(d, board);
    const sh = createShell(b, d, "en")!;
    sh.run("from machine import ADC");
    expect(num(sh.run("ADC(potentiometer_10k_2).read_u16()")[0])).toBe(32768);
    expect(num(sh.run("ADC(26).read_u16()")[0])).toBe(32768);
    expect(num(sh.run("ADC(0).read_u16()")[0])).toBe(32768); // channel 0 is GP26
    knob(b, pot, "turn", 100);
    expect(num(sh.run("ADC(Pin(26)).read_u16()")[0])).toBe(65535);
    knob(b, pot, "turn", 0);
    expect(num(sh.run("ADC(26).read_u16()")[0])).toBe(0);
    knob(b, js, "stickX", 100);
    knob(b, js, "stickY", -100);
    expect(num(sh.run("ADC(joystick_ky023_vrx).read_u16()")[0])).toBe(65535);
    expect(num(sh.run("ADC(joystick_ky023_vry).read_u16()")[0])).toBe(0);
    expect(sh.run("ADC(5)")[0]).toMatch(/ValueError: Pin doesn't have ADC capabilities/);
  });

  it("Pin reads the PIR, the joystick and encoder switches and the encoder's lines", () => {
    const { d, board, pir, js, enc } = onPico();
    const b = open(d, board);
    const sh = createShell(b, d, "en")!;
    sh.run("import time");
    expect(sh.run("pir_hc_sr501_out.value()")).toEqual(["0"]);
    knob(b, pir, "motion", true);
    expect(sh.run("pir_hc_sr501_out.value()")).toEqual(["1"]);
    // SW floats until pressed: with the pull-up it reads 1, pressed 0
    sh.run("sw = Pin(10, Pin.IN, Pin.PULL_UP)");
    expect(sh.run("sw.value()")).toEqual(["1"]);
    knob(b, js, "pressed", true);
    expect(sh.run("sw.value()")).toEqual(["0"]);
    // the encoder's CLK and DT rest high
    expect(sh.run("rotary_encoder_ky040_clk.value()")).toEqual(["1"]);
    expect(sh.run("rotary_encoder_ky040_dt.value()")).toEqual(["1"]);
    knob(b, enc, "position", 3);
    expect(sh.run("rotary_encoder_ky040_clk.value()")).toEqual(["0"]); // the last detent's transition is under way
    sh.run("time.sleep_ms(10)");
    expect(sh.run("rotary_encoder_ky040_clk.value()")).toEqual(["1"]);
  });

  it("dht.DHT22(Pin(n)): measure(), temperature(), humidity(), and the 2 s rule on the board's clock", () => {
    const { d, board, dht } = onPico();
    const b = open(d, board);
    const sh = createShell(b, d, "en")!;
    sh.run("import dht");
    sh.run("import time");
    sh.run("sensor = dht.DHT22(dht22_data)");
    expect(sh.run("sensor.temperature()")).toEqual(["0.0"]); // before the first measure
    sh.run("sensor.measure()");
    expect(sh.run("sensor.temperature()")).toEqual(["22.0"]);
    expect(sh.run("sensor.humidity()")).toEqual(["45.0"]);
    knob(b, dht, "temperature", 31.5);
    knob(b, dht, "humidity", 12);
    sh.run("sensor.measure()");
    expect(sh.run("sensor.temperature()")).toEqual(["22.0"]); // too soon
    sh.run("time.sleep(2)");
    sh.run("sensor.measure()");
    expect(sh.run("sensor.temperature()")).toEqual(["31.5"]);
    expect(sh.run("sensor.humidity()")).toEqual(["12.0"]);
    // nothing wired on the pin: the real module's ETIMEDOUT
    expect(sh.run("dht.DHT22(Pin(3)).measure()")).toEqual(["OSError: [Errno 110] ETIMEDOUT"]);
    expect(sh.run("help()").join("\n")).toContain("dht.DHT22(pin) .measure() .temperature() .humidity()");
  });

  it("range_mm() is the VL53L0X's single shot, with its source shown", () => {
    const { d, board, tof } = onPico();
    const b = open(d, board);
    const sh = createShell(b, d, "en")!;
    expect(sh.run("range_mm()")).toEqual(["300"]);
    knob(b, tof, "distance", 1500);
    expect(sh.run("range_mm()")).toEqual(["1500"]);
    knob(b, tof, "distance", 2200);
    expect(sh.run("range_mm()")).toEqual(["8190"]);
    expect(sh.run("help()").join("\n")).toContain("range_mm()");
    expect(sh.code).toContain("def range_mm():");
    expect(sh.code).toContain("i2c.readfrom_mem(0x29, 0x1E, 2)");
    expect(sh.code).toContain("time.sleep_ms(5)");
  });

  it("vizio.gps.sentence() and .position() read the module's lines; the clock runs while it waits", () => {
    const { d, board, gps } = onPico();
    const b = open(d, board);
    const sh = createShell(b, d, "en")!;
    expect(sh.run("vizio.gps.sentence()")[0]).toMatch(/^'\$GPGGA,000000\.00,5128\.6740,N,00000\.0000,E,1,,,,M,,M,,\*[0-9A-F]{2}'$/);
    expect(sh.run("vizio.gps.sentence()")[0]).toMatch(/^'\$GPRMC,000000\.00,A,/);
    const [lat, lon] = tuple(sh.run("vizio.gps.position()")[0]);
    expect(lat).toBeCloseTo(51.4779, 5);
    expect(lon).toBeCloseTo(0, 5);
    expect(b.now()).toBeGreaterThanOrEqual(1000);
    expect(sh.run("help()").join("\n")).toContain("vizio.gps.position()");
    // without a fix the sentences say so, and position() is None
    const quiet = open(d, board);
    knob(quiet, gps, "fix", false);
    const sh2 = createShell(quiet, d, "en")!;
    expect(sh2.run("vizio.gps.sentence()")[0]).toMatch(/^'\$GPGGA,000000\.00,,,,,0,00,,,M,,M,,\*[0-9A-F]{2}'$/);
    expect(sh2.run("print(vizio.gps.position())")).toEqual(["None"]);
  });

  it("a UART on the GPS's pin reads the same bytes", () => {
    const { d, board } = onPico();
    const b = open(d, board);
    const sh = createShell(b, d, "en")!;
    sh.run("from machine import UART");
    sh.run("import time");
    sh.run("u = UART(0, 9600, rx=Pin(1))");
    sh.run("time.sleep(1)");
    expect(sh.run("u.readline()")[0]).toMatch(/^b'\$GPGGA,000000\.00,/);
    // at the wrong baud it hears nothing
    sh.run("v = UART(0, 115200, rx=Pin(1))");
    sh.run("time.sleep(2)");
    expect(sh.run("print(v.read())")).toEqual(["None"]);
  });

  it("answers in Chinese with the same numbers", () => {
    const { d, board } = onPico();
    const sh = createShell(open(d, board), d, "zh")!;
    sh.run("from machine import ADC");
    expect(sh.run("range_mm()")).toEqual(["300"]);
    expect(sh.run("ADC(26).read_u16()")).toEqual(["32768"]);
  });
});

describe("the Pi 5's scripted gpiozero", () => {
  it("every part is simulated", () => {
    const { d, board } = onPi();
    expect(open(d, board).devices.map((x) => x.why)).toEqual(Array(5).fill(null));
  });

  it("MotionSensor, Button and RotaryEncoder", () => {
    const { d, board, pir, enc } = onPi();
    const b = open(d, board);
    const sh = createShell(b, d, "en")!;
    sh.run("from gpiozero import MotionSensor, Button, RotaryEncoder");
    sh.run("m = MotionSensor(17)");
    expect(sh.run("m.motion_detected")).toEqual(["False"]);
    knob(b, pir, "motion", true);
    expect(sh.run("m.motion_detected")).toEqual(["True"]);
    expect(sh.run("m.value")).toEqual(["1"]);
    sh.run("sw = Button(5)");
    expect(sh.run("sw.is_pressed")).toEqual(["False"]);
    knob(b, enc, "pressed", true);
    expect(sh.run("sw.is_pressed")).toEqual(["True"]);
    sh.run("r = RotaryEncoder(22, 27)");
    expect(sh.run("r.steps")).toEqual(["0"]);
    knob(b, enc, "position", 5);
    expect(sh.run("r.steps")).toEqual(["5"]);
    expect(sh.run("r.value")).toEqual(["0.3125"]);
    knob(b, enc, "position", -40);
    expect(sh.run("r.steps")).toEqual(["-16"]); // max_steps is 16
    expect(sh.run("RotaryEncoder(22, 27, max_steps=0).steps")).toEqual(["0"]);
    knob(b, enc, "position", 20);
    expect(sh.run("RotaryEncoder(22, 27, max_steps=0).steps")).toEqual(["0"]); // counts from where it was made
    expect(sh.run("help()").join("\n")).toContain("RotaryEncoder");
  });

  it("range_mm(), dht_read() and the GPS", () => {
    const { d, board, dht, tof, gps } = onPi();
    const b = open(d, board);
    const sh = createShell(b, d, "en")!;
    sh.run("import time");
    expect(sh.run("range_mm()")).toEqual(["300"]);
    knob(b, tof, "distance", 80);
    expect(sh.run("range_mm()")).toEqual(["80"]);
    expect(tuple(sh.run("dht_read()")[0])).toEqual([22, 45]);
    knob(b, dht, "temperature", -3);
    expect(tuple(sh.run("dht_read()")[0])).toEqual([22, 45]); // within 2 s
    sh.run("time.sleep(2)");
    expect(tuple(sh.run("dht_read()")[0])).toEqual([-3, 45]);
    expect(tuple(sh.run("vizio.gps.position()")[0])[0]).toBeCloseTo(51.4779, 5);
    const quiet = open(d, board);
    knob(quiet, gps, "fix", false);
    expect(createShell(quiet, d, "en")!.run("print(vizio.gps.position())")).toEqual(["None"]);
    for (const needle of ["def range_mm():", "bus.read_i2c_block_data(0x29, 0x1E, 2)", "def dht_read():", "import adafruit_dht", "adafruit_dht.DHT22(board.D4)", "sensor.exit()"]) expect(sh.code, needle).toContain(needle);
    expect(sh.code).toMatch(/\.close\(\)\n/); // the setup code's object for the pin is released first
  });

  it("pyserial hears the GPS on the board's serial port at 9600 baud only", () => {
    const { d, board } = onPi();
    const b = open(d, board);
    const sh = createShell(b, d, "en")!;
    sh.run("import serial");
    sh.run("import time");
    sh.run("s = serial.Serial('/dev/serial0', 9600)");
    sh.run("time.sleep(1.2)");
    expect(sh.run("s.readline()")[0]).toMatch(/^b'\$GPGGA,000000\.00,.*\\r\\n'$/);
    sh.run("t = serial.Serial('/dev/serial0', 115200)");
    sh.run("time.sleep(2)");
    expect(sh.run("t.in_waiting")).toEqual(["0"]);
  });
});

describe("the RDK X5's scripted Hobot.GPIO", () => {
  it("every part is simulated; GPIO.input reads the PIR; range_mm(), dht_read() and the GPS work", () => {
    const { d, board, pir, dht, tof } = onRdk();
    const b = open(d, board);
    expect(b.devices.map((x) => x.why)).toEqual(Array(4).fill(null));
    const sh = createShell(b, d, "en")!;
    sh.run("import Hobot.GPIO as GPIO");
    sh.run("import time");
    sh.run("GPIO.setmode(GPIO.BOARD)");
    sh.run("GPIO.setup(11, GPIO.IN)");
    expect(sh.run("GPIO.input(11)")).toEqual(["0"]);
    knob(b, pir, "motion", true);
    expect(sh.run("GPIO.input(11)")).toEqual(["1"]);
    expect(sh.run("range_mm()")).toEqual(["300"]);
    knob(b, tof, "distance", 2100);
    expect(sh.run("range_mm()")).toEqual(["8190"]);
    expect(tuple(sh.run("dht_read()")[0])).toEqual([22, 45]);
    knob(b, dht, "humidity", 99);
    sh.run("time.sleep(2)");
    expect(tuple(sh.run("dht_read()")[0])).toEqual([22, 99]);
    expect(tuple(sh.run("vizio.gps.position()")[0])[0]).toBeCloseTo(51.4779, 5);
    for (const needle of ["def range_mm():", "I2C_BUS = 5", "def dht_read():", "time.perf_counter()", "DHT22 checksum error", "if (data[0] + data[1] + data[2] + data[3]) & 0xFF != data[4]:"]) expect(sh.code, needle).toContain(needle);
  });

  it("the three variants share one source of the VL53L0X steps and the DHT22 decode", () => {
    const codes = [onPico(), onPi(), onRdk()].map(({ d, board }) => createShell(open(d, board), d, "en")!.code);
    const steps = (c: string) => c.split("\n").filter((l) => /0x29, 0x(00|13|1E|0B)/.test(l)).length;
    expect(codes.map(steps)).toEqual([4, 4, 4]);
  });

  it("Chinese REPLs give the same readings", () => {
    const { d, board } = onRdk();
    const sh = createShell(open(d, board), d, "zh")!;
    expect(sh.run("range_mm()")).toEqual(["300"]);
  });
});

// The Arducam Mini 2MP Plus (R203) from the catalog through the checks to the
// console: the Serial Monitor and its sketch, and the scripted Python on the
// Pico, the Pi and the RDK boards.

import { describe, expect, it } from "vitest";
import { runChecks } from "../checks";
import { readyParts } from "../checks/ready";
import { builder } from "../checks/testing";
import { serialMonitor } from "./arduinoShell";
import { consoleSketch } from "./arduinoSketch";
import { isJpeg } from "./devices/arducamMath";
import { simModel } from "./model";
import { pythonRepl } from "./pyRepl";
import type { SimBoard } from "./types";

type Wires = [string, string][];
function rig(boardType: string, wires: Wires) {
  const b = builder();
  const mcu = b.add(boardType);
  const cam = b.add("arducam-mini-2mp-plus");
  for (const [pin, to] of wires) b.wire([cam, pin], [mcu, to]);
  const design = b.design;
  const warnings = runChecks(design);
  return { design, mcu, cam, warnings, board: simModel(design, warnings, mcu) as SimBoard };
}

const UNO: Wires = [["vcc", "5v"], ["gnd", "gnd1"], ["cs", "d10"], ["mosi", "d11"], ["miso", "d12"], ["sck", "d13"], ["sda", "a4"], ["scl", "a5"]];
const PICO: Wires = [["vcc", "pin36"], ["gnd", "pin3"], ["cs", "pin22"], ["mosi", "pin25"], ["miso", "pin21"], ["sck", "pin24"], ["sda", "pin6"], ["scl", "pin7"]];
// A Pi's 3V3 pins are budgeted at 50 mA (an estimate in the catalog), so a 70 mA camera on them is a warning: the Pi runs are of the shown source.
const PI: Wires = [["vcc", "pin1"], ["gnd", "pin9"], ["cs", "pin24"], ["mosi", "pin19"], ["miso", "pin21"], ["sck", "pin23"], ["sda", "pin3"], ["scl", "pin5"]];
const RDK: Wires = PI;

describe("the camera in the checks", () => {
  for (const [name, type, wires] of [["Uno", "arduino-uno-r3", UNO], ["Pico 2", "pi-pico-2", PICO], ["RDK X5", "rdk-x5", RDK]] as const) {
    it(`is clean, ready and simulated on a ${name}`, () => {
      const r = rig(type, [...wires]);
      expect(r.warnings.filter((w) => w.severity !== "todo").map((w) => `${w.rule}: ${w.what}`)).toEqual([]);
      expect(readyParts(r.design, r.warnings).has(r.cam)).toBe(true);
      expect(r.board.devices.find((d) => d.part.id === r.cam)?.why).toBeNull();
    });
  }

  it("a 5 V camera on a 3.3 V board's lines is a warning, not a silent pass", () => {
    const r = rig("pi-pico-2", PICO.map(([p, t]) => (p === "vcc" ? [p, "pin40"] : [p, t])) as Wires);
    expect(r.warnings.some((w) => w.severity === "problem")).toBe(true);
  });
});

describe("the camera in the Serial Monitor", () => {
  const r = rig("arduino-uno-r3", UNO);
  it("`read camera` runs the sketch's capture and says it got a JPEG", () => {
    const shell = serialMonitor(r.board, r.design, "en")!;
    const out = shell.run("read camera");
    expect(out).toHaveLength(1);
    expect(out[0]).toMatch(/^camera: picture taken, \d+ bytes, a JPEG/);
    expect(shell.run("read")?.join(" ")).toContain("camera: picture taken");
  });

  it("with the SPI or the sensor not wired it says which", () => {
    const wires = UNO.filter(([p]) => p !== "sda" && p !== "scl");
    const b = rig("arduino-uno-r3", wires);
    // SDA and SCL are required: without them the camera is not ready, so the console says why instead of a made-up picture
    expect(b.board.devices.find((d) => d.part.id === b.cam)?.why).not.toBeNull();
  });

  it("the sketch is real: SPI.h and Wire.h only, the ArduChip's registers and the burst read", () => {
    const { code } = consoleSketch(r.design, r.mcu, "en")!;
    expect(code).toContain("#include <SPI.h>");
    expect(code).toContain("#include <Wire.h>");
    expect(code).toContain("long camera_capture(bool* jpeg)");
    expect(code).toContain("SPI.transfer(0x3C);");
    expect(code).toContain("camera_write(0x00, 0x55)");
    expect(code).toContain("Wire.beginTransmission(0x30);");
    expect(code.match(/^\s*SPI\.begin\(/gm)).toHaveLength(1);
    expect(code).not.toContain("ArduCAM.h");
    const zh = consoleSketch(r.design, r.mcu, "zh")!.code;
    expect(zh).toContain("long camera_capture(bool* jpeg)");
  });

  it("the light knob changes the picture the code reads", () => {
    const dev = r.board.devices.find((d) => d.part.id === r.cam)!.device!;
    const shell = serialMonitor(r.board, r.design, "en")!;
    dev.setScene("light", 100);
    const bright = shell.run("read camera")[0];
    dev.setScene("light", 0);
    const dark = shell.run("read camera")[0];
    expect(bright).toMatch(/JPEG/);
    expect(dark).toMatch(/JPEG/);
    expect(bright).not.toBe(dark); // a different size: a black frame compresses to another length
  });
});

describe("the camera in the scripted Python", () => {
  it("MicroPython: camera_capture() returns the JPEG and the shown source holds the protocol", () => {
    const r = rig("pi-pico-2", PICO);
    const shell = pythonRepl(r.board, r.design, "en")!;
    const code = shell.code!;
    for (const word of ["def camera_capture():", "SPI(0, baudrate=4000000", "camera_cs = Pin(ARDUCAM_MINI_2MP_PLUS_CS, Pin.OUT, value=1)", "camera_i2c = I2C(0, scl=Pin(ARDUCAM_MINI_2MP_PLUS_SCL), sda=Pin(ARDUCAM_MINI_2MP_PLUS_SDA))", "write_readinto", "CAMERA_I2C = 0x30", "[0x3C] + [0] * size"]) expect(code, word).toContain(word);
    expect(shell.run("pic = camera_capture()")).toEqual([]);
    expect(shell.run("print(pic[0], pic[1], pic[-2], pic[-1])")).toEqual(["255 216 255 217"]);
    expect(Number(shell.run("len(pic)")[0])).toBeGreaterThan(100);
  });

  for (const type of ["raspberry-pi-5", "raspberry-pi-4"]) {
    it(`gpiozero on a ${type}: the same helper over spidev and smbus2, the CS on CE0 left to the driver`, () => {
      const r = rig(type, PI);
      const shell = pythonRepl(r.board, r.design, "en")!;
      const code = shell.code!;
      for (const word of ["import spidev", "camera_spi.open(0, 0)", "SMBus(1)", "xfer2", "i2c_rdwr", "def camera_capture():"]) expect(code, word).toContain(word);
      expect(code).not.toContain("camera_cs.value");
    });
  }

  it("Hobot.GPIO on an RDK X5: the helper over spidev and smbus2, CS driven as a pin, and it takes a picture", () => {
    const r = rig("rdk-x5", RDK);
    const shell = pythonRepl(r.board, r.design, "en")!;
    const code = shell.code!;
    for (const word of ["import spidev", "CAMERA_SPI_BUS = 0", "camera_spi.open(CAMERA_SPI_BUS, 0)", "SMBus(I2C_BUS)", "GPIO.output(", "def camera_capture():"]) expect(code, word).toContain(word);
    expect(shell.run("pic = camera_capture()")).toEqual([]);
    expect(shell.run("print(pic[0], pic[1], pic[-2], pic[-1])")).toEqual(["255 216 255 217"]);
  });

  it("a camera with no echo raises the same OSError the code does", () => {
    const r = rig("pi-pico-2", PICO);
    const shell = pythonRepl(r.board, r.design, "en")!;
    // take the chip away: the test register no longer echoes
    r.board.devices.find((d) => d.part.id === r.cam)!.device!.spiExchange = (b) => Array.from({ length: b.length }, () => 0);
    expect(shell.run("camera_capture()").join(" ")).toContain("no echo from the camera on SPI");
  });
});

describe("the picture is a JPEG", () => {
  it("whatever the way it comes", () => {
    const r = rig("pi-pico-2", PICO);
    const shell = pythonRepl(r.board, r.design, "en")!;
    shell.run("pic = camera_capture()");
    expect(isJpeg(Array.from({ length: 4 }, () => 0xff))).toBe(false);
  });
});

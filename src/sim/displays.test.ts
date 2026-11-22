// The LCD 1602 (I²C) and the MAX7219 matrix, from the catalog through the
// checks to the console: rulings R176.

import { describe, expect, it } from "vitest";
import { runChecks } from "../checks";
import { readyParts } from "../checks/ready";
import { builder } from "../checks/testing";
import { serialMonitor } from "./arduinoShell";
import { consoleSketch } from "./arduinoSketch";
import { lcdPython, matrixPython } from "./devices/displayPython";
import { LCD1602_ADDRESS } from "./devices/lcd1602";
import { simModel } from "./model";
import type { SimBoard, SimVisual } from "./types";

const problems = (d: Parameters<typeof runChecks>[0]) => runChecks(d).filter((w) => w.severity !== "todo").map((w) => w.rule);

function unoRig() {
  const b = builder();
  const uno = b.add("arduino-uno-r3");
  const lcd = b.add("lcd-1602-i2c");
  const matrix = b.add("max7219-matrix");
  b.wire([lcd, "vcc"], [uno, "5v"]);
  b.wire([lcd, "gnd"], [uno, "gnd1"]);
  b.wire([lcd, "sda"], [uno, "a4"]);
  b.wire([lcd, "scl"], [uno, "a5"]);
  b.wire([matrix, "vcc"], [uno, "5v"]);
  b.wire([matrix, "gnd"], [uno, "gnd2"]);
  b.wire([matrix, "din"], [uno, "d7"]);
  b.wire([matrix, "cs"], [uno, "d5"]);
  b.wire([matrix, "clk"], [uno, "d6"]);
  return { b, uno, lcd, matrix };
}

const boardOf = (design: Parameters<typeof runChecks>[0], id: string): SimBoard => simModel(design, runChecks(design), id);
const visual = (board: SimBoard, id: string): SimVisual | undefined => board.visuals().get(id);

describe("the two displays in the checks", () => {
  it("the LCD alone on an Uno is clean and ready", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const lcd = b.add("lcd-1602-i2c");
    b.wire([lcd, "vcc"], [uno, "5v"]);
    b.wire([lcd, "gnd"], [uno, "gnd1"]);
    b.wire([lcd, "sda"], [uno, "a4"]);
    b.wire([lcd, "scl"], [uno, "a5"]);
    const warnings = runChecks(b.design);
    expect(warnings).toEqual([]);
    expect(readyParts(b.design, warnings).has(lcd)).toBe(true);
  });

  it("the matrix on an Uno is clean and ready: its 330 mA is inside the 5V pin's budget when nothing else draws from it", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const matrix = b.add("max7219-matrix");
    b.wire([matrix, "vcc"], [uno, "5v"]);
    b.wire([matrix, "gnd"], [uno, "gnd1"]);
    b.wire([matrix, "din"], [uno, "d7"]);
    b.wire([matrix, "cs"], [uno, "d5"]);
    b.wire([matrix, "clk"], [uno, "d6"]);
    const warnings = runChecks(b.design);
    expect(warnings).toEqual([]);
    expect(readyParts(b.design, warnings).has(matrix)).toBe(true);
  });

  it("on a 3.3 V board both read a high that is too low: 3.5 V is what they need", () => {
    const b = builder();
    const esp = b.add("esp32-devkitc");
    const lcd = b.add("lcd-1602-i2c");
    b.wire([lcd, "vcc"], [esp, "5v"]);
    b.wire([lcd, "gnd"], [esp, "gnd1"]);
    b.wire([lcd, "sda"], [esp, "gpio21"]);
    b.wire([lcd, "scl"], [esp, "gpio22"]);
    expect(problems(b.design)).toContain("voltage-mismatch");

    const m = builder();
    const esp2 = m.add("esp32-devkitc");
    const matrix = m.add("max7219-matrix");
    m.wire([matrix, "vcc"], [esp2, "5v"]);
    m.wire([matrix, "gnd"], [esp2, "gnd1"]);
    m.wire([matrix, "din"], [esp2, "gpio23"]);
    expect(problems(m.design)).toContain("voltage-mismatch");
  });
});

describe("the LCD's device", () => {
  function lcdBoard() {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const lcd = b.add("lcd-1602-i2c");
    b.wire([lcd, "vcc"], [uno, "5v"]);
    b.wire([lcd, "gnd"], [uno, "gnd1"]);
    b.wire([lcd, "sda"], [uno, "a4"]);
    b.wire([lcd, "scl"], [uno, "a5"]);
    return { board: boardOf(b.design, uno), lcd, design: b.design, uno };
  }

  /** The bytes a driver sends: what `lcdPython` does, in TypeScript. */
  function drive(write: (bytes: number[]) => void, lines: string[]) {
    const send = (value: number, rs = 0) => {
      const hi = (value & 0xf0) | 0x08 | rs;
      const lo = ((value << 4) & 0xf0) | 0x08 | rs;
      write([hi | 0x04, hi, lo | 0x04, lo]);
    };
    for (const half of [0x30, 0x30, 0x30, 0x20]) write([half | 0x0c, half | 0x08]);
    for (const c of [0x28, 0x0c, 0x06, 0x01]) send(c);
    lines.forEach((text, row) => {
      send(0x80 | (0x40 * row));
      for (const ch of text.slice(0, 16)) send(ch.charCodeAt(0), 1);
    });
  }

  it("answers at 0x27 and shows nothing until the code turns the display on", () => {
    const { board, lcd } = lcdBoard();
    expect(board.i2cDevice(LCD1602_ADDRESS)).toBeTruthy();
    expect(visual(board, lcd)).toEqual({ kind: "oled", lines: [] });
  });

  it("a real driver's bytes put text on it: start-up, 4-bit mode, then each line at its address", () => {
    const { board, lcd } = lcdBoard();
    const dev = board.i2cDevice(LCD1602_ADDRESS)!;
    drive((bytes) => dev.i2c!.write(bytes, 0), ["Hello", "from Vizio"]);
    expect(visual(board, lcd)).toEqual({ kind: "oled", lines: ["Hello", "from Vizio"] });
  });

  it("clear empties it, display off blanks it without losing the text, and a write past column 16 is off the glass", () => {
    const { board, lcd } = lcdBoard();
    const dev = board.i2cDevice(LCD1602_ADDRESS)!;
    const w = (bytes: number[]) => dev.i2c!.write(bytes, 0);
    const send = (value: number, rs = 0) => {
      const hi = (value & 0xf0) | 0x08 | rs;
      const lo = ((value << 4) & 0xf0) | 0x08 | rs;
      w([hi | 0x04, hi, lo | 0x04, lo]);
    };
    drive(w, ["abcdefghijklmnopqrstuvwxyz", "2"]);
    expect(visual(board, lcd)).toEqual({ kind: "oled", lines: ["abcdefghijklmnop", "2"] });
    send(0x08); // display off
    expect(visual(board, lcd)).toEqual({ kind: "oled", lines: [] });
    send(0x0c); // on again: the text is still there
    expect(visual(board, lcd)).toEqual({ kind: "oled", lines: ["abcdefghijklmnop", "2"] });
    send(0x01);
    expect(visual(board, lcd)).toEqual({ kind: "oled", lines: ["", ""] });
  });

  it("the Serial Monitor's lcd command shows the text in rows of 16, two rows", () => {
    const { board, lcd, design } = lcdBoard();
    const shell = serialMonitor(board, design, "en")!;
    expect(shell.run("lcd Hello from Vizio, how are you today?")).toEqual(["lcd: shown"]);
    expect(visual(board, lcd)).toEqual({ kind: "oled", lines: ["Hello from Vizio", ", how are you to"] });
    expect(shell.run("lcd")[0]).toContain("give some text to show");
  });

  it("the sketch drives the backpack over Wire with no library", () => {
    const { design, uno } = lcdBoard();
    const { code } = consoleSketch(design, uno, "en")!;
    expect(code).toContain("#include <Wire.h>");
    expect(code).toContain("Wire.beginTransmission(0x27);");
    expect(code).toContain("lcd_byte(0x28, 0);");
    expect(code).not.toContain("LiquidCrystal");
  });

  it("the Python helper's source is the same protocol", () => {
    const src = lcdPython("machine", "").join("\n");
    expect(src).toContain("i2c.writeto(0x27, bytes(bits))");
    expect(lcdPython("smbus", "").join("\n")).toContain("bus.write_byte(0x27, b)");
  });
});

describe("the matrix's device", () => {
  function shiftOut(board: SimBoard, pins: { din: string; cs: string; clk: string }, reg: number, value: number) {
    const level = (pin: string, l: 0 | 1) => board.write(pin, { kind: "level", level: l });
    level(pins.cs, 0);
    const packet = (reg << 8) | value;
    for (let bit = 15; bit >= 0; bit--) {
      level(pins.din, ((packet >> bit) & 1) as 0 | 1);
      level(pins.clk, 1);
      level(pins.clk, 0);
    }
    level(pins.cs, 1);
  }

  function matrixBoard() {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const matrix = b.add("max7219-matrix");
    b.wire([matrix, "vcc"], [uno, "5v"]);
    b.wire([matrix, "gnd"], [uno, "gnd2"]);
    b.wire([matrix, "din"], [uno, "d7"]);
    b.wire([matrix, "cs"], [uno, "d5"]);
    b.wire([matrix, "clk"], [uno, "d6"]);
    return { design: b.design, uno, matrix };
  }

  it("the rig is clean and the matrix ready", () => {
    const { design, matrix } = matrixBoard();
    const warnings = runChecks(design);
    expect(warnings).toEqual([]);
    expect(readyParts(design, warnings).has(matrix)).toBe(true);
  });

  it("is blank at power-up, and stays blank in shutdown whatever the rows hold", () => {
    const { design, uno, matrix } = matrixBoard();
    const board = boardOf(design, uno);
    const pins = { din: "d7", cs: "d5", clk: "d6" };
    expect(visual(board, matrix)).toEqual({ kind: "matrix", rows: [0, 0, 0, 0, 0, 0, 0, 0] });
    shiftOut(board, pins, 0x1, 0xff);
    expect(visual(board, matrix)).toEqual({ kind: "matrix", rows: [0, 0, 0, 0, 0, 0, 0, 0] });
    // Out of shutdown it scans one digit until the scan limit says more.
    shiftOut(board, pins, 0xc, 1);
    expect(visual(board, matrix)).toEqual({ kind: "matrix", rows: [0xff, 0, 0, 0, 0, 0, 0, 0] });
    shiftOut(board, pins, 0x2, 0x81);
    shiftOut(board, pins, 0xb, 7);
    expect(visual(board, matrix)).toEqual({ kind: "matrix", rows: [0xff, 0x81, 0, 0, 0, 0, 0, 0] });
    // Display test lights every LED, and leaves the rows as they were.
    shiftOut(board, pins, 0xf, 1);
    expect(visual(board, matrix)).toEqual({ kind: "matrix", rows: new Array(8).fill(0xff) });
    shiftOut(board, pins, 0xf, 0);
    expect(visual(board, matrix)).toEqual({ kind: "matrix", rows: [0xff, 0x81, 0, 0, 0, 0, 0, 0] });
  });

  it("the Serial Monitor's matrix command takes on, off or 16 hex digits", () => {
    const { design, uno, matrix } = matrixBoard();
    const board = boardOf(design, uno);
    const shell = serialMonitor(board, design, "en")!;
    expect(shell.run("matrix 183c7effff7e3c18")).toEqual(["matrix: shown"]);
    // The sketch's setup leaves shutdown and scans all 8 rows; the shell mirrors that on its first command.
    expect(visual(board, matrix)).toEqual({ kind: "matrix", rows: [0x18, 0x3c, 0x7e, 0xff, 0xff, 0x7e, 0x3c, 0x18] });
    expect(shell.run("matrix off")).toEqual(["matrix: shown"]);
    expect(visual(board, matrix)).toEqual({ kind: "matrix", rows: new Array(8).fill(0) });
    expect(shell.run("matrix on")).toEqual(["matrix: shown"]);
    expect(visual(board, matrix)).toEqual({ kind: "matrix", rows: new Array(8).fill(0xff) });
    expect(shell.run("matrix 12")[0]).toContain("16 hex digits");
  });

  it("the sketch shifts the packets out with shiftOut and no library", () => {
    const { design, uno } = matrixBoard();
    const { code } = consoleSketch(design, uno, "en")!;
    expect(code).toContain("shiftOut(");
    expect(code).toContain("matrix_send(0x0C, 1);");
    expect(code).not.toContain("LedControl");
    expect(matrixPython("").join("\n")).toContain("clk.value(1)");
  });
});

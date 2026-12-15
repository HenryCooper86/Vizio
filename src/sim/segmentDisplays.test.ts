// The segment, alphanumeric and e-paper displays (R199): from the catalog
// through the checks to the console, in the Serial Monitor, the scripted
// Python and the pin-level protocols a real driver speaks.

import { describe, expect, it } from "vitest";
import { runChecks } from "../checks";
import { readyParts } from "../checks/ready";
import { builder } from "../checks/testing";
import { starterProgram } from "../program/starterProgram";
import { serialMonitor } from "./arduinoShell";
import { consoleSketch } from "./arduinoSketch";
import { cellsText } from "./devices/digitsMath";
import { EPAPER_REFRESH_MS } from "./devices/epaper";
import { HT16K33_ADDRESS } from "./devices/ht16k33";
import { simModel } from "./model";
import { pythonRepl } from "./pyRepl";
import type { SimBoard, SimVisual } from "./types";

const visual = (board: SimBoard, id: string): SimVisual | undefined => board.visuals().get(id);
const text = (v: SimVisual | undefined) => (v?.kind === "digits" ? cellsText(v.cells, v.segments) : "<not digits>");

function rig(boardType = "arduino-uno-r3") {
  const b = builder();
  const uno = b.add(boardType);
  const tm = b.add("tm1637-display");
  const digits = b.add("max7219-digits");
  const alpha = b.add("ht16k33-alphanumeric");
  const paper = b.add("epaper-2in13-v4");
  b.wire([tm, "vcc"], [uno, "5v"]);
  b.wire([tm, "gnd"], [uno, "gnd1"]);
  b.wire([tm, "clk"], [uno, "d2"]);
  b.wire([tm, "dio"], [uno, "d3"]);
  // The 8-digit module's 330 mA is its own cells' to give, not the 5V pin's.
  const pack = b.add("aa-pack-4", { cells: "nimh" });
  b.wire([digits, "vcc"], [pack, "plus"]);
  b.wire([digits, "gnd"], [pack, "minus"]);
  b.wire([pack, "minus"], [uno, "gnd2"]);
  b.wire([digits, "din"], [uno, "d7"]);
  b.wire([digits, "cs"], [uno, "d5"]);
  b.wire([digits, "clk"], [uno, "d6"]);
  b.wire([alpha, "vcc"], [uno, "5v"]);
  b.wire([alpha, "gnd"], [uno, "gnd1"]);
  b.wire([alpha, "sda"], [uno, "a4"]);
  b.wire([alpha, "scl"], [uno, "a5"]);
  b.wire([paper, "vcc"], [uno, "5v"]);
  b.wire([paper, "gnd"], [uno, "gnd2"]);
  b.wire([paper, "din"], [uno, "d11"]);
  b.wire([paper, "clk"], [uno, "d13"]);
  b.wire([paper, "cs"], [uno, "d10"]);
  b.wire([paper, "dc"], [uno, "d9"]);
  b.wire([paper, "rst"], [uno, "d8"]);
  b.wire([paper, "busy"], [uno, "d4"]);
  const design = b.design;
  return { design, uno, tm, digits, alpha, paper, board: simModel(design, runChecks(design), uno) };
}

/** A bit-banged byte on the two TM1637 pins, as the sketch's code clocks it, ending with the ninth clock. */
function tmByte(board: SimBoard, byte: number) {
  const w = (pin: string, level: 0 | 1) => board.write(pin, { kind: "level", level });
  for (let i = 0; i < 8; i++) {
    w("d2", 0);
    w("d3", ((byte >> i) & 1) as 0 | 1);
    w("d2", 1);
  }
  w("d2", 0);
  w("d2", 1);
  w("d2", 0);
}
const tmStart = (board: SimBoard) => {
  const w = (pin: string, level: 0 | 1) => board.write(pin, { kind: "level", level });
  w("d3", 1);
  w("d2", 1);
  w("d3", 0);
};
const tmStop = (board: SimBoard) => {
  const w = (pin: string, level: 0 | 1) => board.write(pin, { kind: "level", level });
  w("d2", 0);
  w("d3", 0);
  w("d2", 1);
  w("d3", 1);
};

describe("the four displays in the checks and the console", () => {
  it("every one is simulated and ready", () => {
    const r = rig();
    const warnings = runChecks(r.design);
    expect(warnings.map((w) => `${w.rule}: ${w.what}`)).toEqual([]);
    const ready = readyParts(r.design, warnings);
    for (const id of [r.tm, r.digits, r.alpha, r.paper]) expect(ready.has(id), id).toBe(true);
    expect(r.board.devices.filter((d) => [r.tm, r.digits, r.alpha, r.paper].includes(d.part.id)).map((d) => d.why)).toEqual([null, null, null, null]);
  });

  it("the HT16K33 answers at 0x70 and is dark until the code turns it on", () => {
    const r = rig();
    expect(r.board.i2cDevice(HT16K33_ADDRESS)).toBeTruthy();
    const v = visual(r.board, r.alpha);
    expect(v).toMatchObject({ kind: "digits", segments: 14, level: 0 });
  });
});

describe("the TM1637's pull-ups (R202)", () => {
  /** The module's VCC on `supply`, its DIO and CLK on two of an ESP32's pins. */
  function tm(supply: "5v" | "3v3") {
    const b = builder();
    const esp = b.add("esp32-devkitc");
    const t = b.add("tm1637-display");
    b.wire([esp, supply], [t, "vcc"]);
    b.wire([esp, "gnd1"], [t, "gnd"]);
    b.wire([esp, "gpio18"], [t, "dio"]);
    b.wire([esp, "gpio19"], [t, "clk"]);
    return runChecks(b.design).map((w) => w.rule);
  }

  it("on 5 V holds a 3.3 V board's pins at 5 V through its 10 kΩ pull-ups, a problem on both lines", () => {
    expect(tm("5v")).toEqual(["voltage-mismatch", "voltage-mismatch"]);
  });

  it("on the board's 3.3 V is fine", () => {
    expect(tm("3v3")).toEqual([]);
  });
});

describe("the Serial Monitor", () => {
  it("tm1637, digits and alpha put text on the displays", () => {
    const r = rig();
    const shell = serialMonitor(r.board, r.design, "en")!;
    shell.run("tm1637 12.34");
    expect(text(visual(r.board, r.tm))).toBe("12.34");
    shell.run("digits 1234 5678");
    expect(text(visual(r.board, r.digits))).toBe("1234 567");
    shell.run("alpha HI");
    expect(text(visual(r.board, r.alpha)).trim()).toBe("HI");
    expect(shell.run("alpha")[0]).toContain("4 characters");
  });

  it("epaper: BUSY goes high for the refresh, and the picture changes only when it ends", () => {
    const r = rig();
    const shell = serialMonitor(r.board, r.design, "en")!;
    const ink = () => {
      const v = visual(r.board, r.paper);
      return v?.kind === "epaper" ? v : null;
    };
    expect(ink()!.ink.every((x) => x === 0)).toBe(true);
    expect(shell.run("epaper")[0]).toContain("BUSY");
    expect(shell.run("epaper black")[0]).toContain("refreshing");
    expect(ink()!.busy).toBe(true);
    expect(ink()!.ink.every((x) => x === 0)).toBe(true); // not yet
    expect(r.board.read("d4", null)).toBe(1);
    r.board.tick(EPAPER_REFRESH_MS + 100);
    expect(ink()!.busy).toBe(false);
    expect(ink()!.ink.every((x) => x === 1)).toBe(true);
    expect(ink()!.refreshes).toBe(1);
    expect(r.board.read("d4", null)).toBe(0);
    expect(shell.run("epaper dots")[0]).toContain("white, black, stripes or box");
    expect(shell.run("read epaper")[0]).not.toContain("BUSY");
  });

  it("the sketch uses core functions only", () => {
    const r = rig();
    const { code } = consoleSketch(r.design, r.uno, "en")!;
    for (const word of ["tm1637_show", "digits_show", "alpha_show", "epaper_show", "shiftOut("]) expect(code, word).toContain(word.replace("tm1637_show", "tm1637").replace("digits_show", "digits"));
    expect(code).not.toMatch(/#include <(TM1637|LedControl|Adafruit_LEDBackpack|GxEPD)/);
  });
});

describe("what a real driver's pin writes do", () => {
  it("TM1637: data command, address, four digits, display on", () => {
    const r = rig();
    tmStart(r.board);
    tmByte(r.board, 0x40);
    tmStop(r.board);
    tmStart(r.board);
    tmByte(r.board, 0xc0);
    for (const seg of [0x06, 0x5b, 0x4f, 0x66]) tmByte(r.board, seg); // 1 2 3 4
    tmStop(r.board);
    // Dark until the brightness command turns it on.
    expect(visual(r.board, r.tm)).toMatchObject({ kind: "digits", level: 0 });
    tmStart(r.board);
    tmByte(r.board, 0x8f);
    tmStop(r.board);
    expect(text(visual(r.board, r.tm))).toBe("1234");
    expect(visual(r.board, r.tm)).toMatchObject({ level: 14 / 16 });
  });

  it("TM1637 acknowledges each byte by pulling DIO low", () => {
    const r = rig();
    tmStart(r.board);
    for (let i = 0; i < 8; i++) {
      r.board.write("d2", { kind: "level", level: 0 });
      r.board.write("d3", { kind: "level", level: 0 });
      r.board.write("d2", { kind: "level", level: 1 });
    }
    r.board.write("d2", { kind: "level", level: 0 });
    expect(r.board.read("d3", null)).toBe(0);
  });

  it("MAX7219 digits: Code B decoding and the scan limit", () => {
    const r = rig();
    const send = (reg: number, value: number) => {
      const w = (pin: string, level: 0 | 1) => r.board.write(pin, { kind: "level", level });
      w("d5", 0);
      for (const byte of [reg, value]) for (let i = 7; i >= 0; i--) {
        w("d6", 0);
        w("d7", ((byte >> i) & 1) as 0 | 1);
        w("d6", 1);
      }
      w("d6", 0);
      w("d5", 1);
    };
    send(0x0c, 1);
    send(0x09, 0xff);
    send(0x0b, 3); // four digits scanned
    for (const [reg, v] of [[1, 4], [2, 3], [3, 2], [4, 1]]) send(reg, v);
    send(0x05, 9); // beyond the scan limit: not shown
    expect(text(visual(r.board, r.digits)).trim()).toBe("1234");
  });

  it("HT16K33: oscillator, display on and the RAM words", () => {
    const r = rig();
    const dev = r.board.i2cDevice(HT16K33_ADDRESS)!;
    dev.i2c!.write([0x21], 0);
    dev.i2c!.write([0x81], 0);
    dev.i2c!.write([0xef], 0);
    // "A" in the 14-segment font is a, b, c, e, f, g1, g2.
    dev.i2c!.write([0x00, 0xf7, 0x00], 0);
    expect(text(visual(r.board, r.alpha))).toContain("A");
    expect(visual(r.board, r.alpha)).toMatchObject({ level: 1 });
    dev.i2c!.write([0x80], 0); // display off
    expect(visual(r.board, r.alpha)).toMatchObject({ level: 0 });
  });
});

describe("the scripted Python on the Pico", () => {
  function pico() {
    const b = builder();
    const board = b.add("pi-pico-2");
    const tm = b.add("tm1637-display");
    const digits = b.add("max7219-digits");
    const alpha = b.add("ht16k33-alphanumeric");
    const paper = b.add("epaper-2in13-v4");
    const shifter = b.add("level-shifter-bss138");
    const pack = b.add("aa-pack-4", { cells: "nimh" });
    const wires: [string, string, string][] = [
      [tm, "vcc", "pin36"], [tm, "gnd", "pin3"], [tm, "clk", "pin4"], [tm, "dio", "pin5"],
      [alpha, "vcc", "pin36"], [alpha, "gnd", "pin8"], [alpha, "sda", "pin6"], [alpha, "scl", "pin7"],
      [paper, "vcc", "pin36"], [paper, "gnd", "pin13"], [paper, "din", "pin25"], [paper, "clk", "pin24"], [paper, "cs", "pin22"],
      [paper, "dc", "pin21"], [paper, "rst", "pin26"], [paper, "busy", "pin27"],
    ];
    for (const [id, pin, to] of wires) b.wire([id, pin], [board, to]);
    // The 8-digit module needs more than a 3.3 V board's high, and its own cells for 330 mA.
    b.wire([digits, "vcc"], [pack, "plus"]);
    b.wire([digits, "gnd"], [pack, "minus"]);
    b.wire([pack, "minus"], [board, "pin18"]);
    b.wire([shifter, "lv"], [board, "pin36"]);
    b.wire([shifter, "hv"], [pack, "plus"]);
    b.wire([shifter, "gnd1"], [board, "pin38"]);
    b.wire([board, "pin10"], [shifter, "lv1"]);
    b.wire([shifter, "hv1"], [digits, "din"]);
    b.wire([board, "pin12"], [shifter, "lv2"]);
    b.wire([shifter, "hv2"], [digits, "cs"]);
    b.wire([board, "pin14"], [shifter, "lv3"]);
    b.wire([shifter, "hv3"], [digits, "clk"]);
    return { design: b.design, board, tm, digits, alpha, paper };
  }

  it("the helpers show text and start a refresh, and the shown source holds them", () => {
    const p = pico();
    expect(runChecks(p.design).filter((w) => w.severity === "problem").map((w) => w.what)).toEqual([]);
    const board = simModel(p.design, runChecks(p.design), p.board);
    const shell = pythonRepl(board, p.design, "en")!;
    const code = shell.code!;
    for (const def of ["def tm1637_text(text):", "def digits_text(text):", "def alpha_text(text):", "def epaper_show(pattern='stripes'):"]) expect(code, def).toContain(def);
    expect(shell.run('tm1637_text("12.34")')).toEqual([]);
    expect(text(visual(board, p.tm))).toBe("12.34");
    expect(shell.run('digits_text("1234")')).toEqual([]);
    expect(text(visual(board, p.digits)).trim()).toBe("1234");
    expect(shell.run('alpha_text("HI")')).toEqual([]);
    expect(text(visual(board, p.alpha)).trim()).toBe("HI");
    expect(shell.run('epaper_show("box")')).toEqual([]);
    expect(visual(board, p.paper)).toMatchObject({ kind: "epaper", busy: true });
    expect(shell.run('epaper_show("dots")').join(" ")).toContain("ValueError");
  });
});

describe("the starter program", () => {
  it("gives every display a job on an Uno, in both languages, with core libraries only", () => {
    const r = rig();
    for (const lang of ["en", "zh"] as const) {
      const p = starterProgram(r.design, r.uno, lang)!;
      const code = p.code;
      for (const word of ["tm1637_show", "digits_show", "alpha_show", "epaper_show", "shiftOut("]) expect(code, `${lang} ${word}`).toContain(word.replace("tm1637_show", "tm1637").replace("digits_show", "digits"));
      expect(code).not.toMatch(/#include <(TM1637|LedControl|Adafruit_LEDBackpack|GxEPD)/);
    }
  });
});

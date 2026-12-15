// What the bench lights, without WebGL: a board's LEDs, an LED part, and an
// LED matrix's 64 LEDs from the console's `matrix` visual (R177).

import { describe, expect, it } from "vitest";
import { runChecks } from "../checks";
import { builder } from "../checks/testing";
import { shapeOf } from "../parts/shapeData";
import { serialMonitor } from "../sim/arduinoShell";
import { simModel } from "../sim/model";
import { benchLayout } from "./layout";
import { litNow, matrixDots } from "./lit";

describe("an LED matrix on the bench (R177)", () => {
  it("matrixDots reads a byte a row, top first, bit 7 at the left", () => {
    const dots = matrixDots({ kind: "matrix", rows: [0x80, 0x01, 0, 0, 0, 0, 0, 0xff] });
    expect(dots).toHaveLength(64);
    expect(dots.flatMap((d, i) => (d ? [i] : []))).toEqual([0, 15, 56, 57, 58, 59, 60, 61, 62, 63]);
    expect(matrixDots(undefined).some(Boolean)).toBe(false);
    expect(matrixDots({ kind: "led", brightness: 1 }).some(Boolean)).toBe(false);
  });

  it("the matrix's shape has a square face on top of its block for the bench to light", () => {
    const f = shapeOf("max7219-matrix")!.features.filter((x) => x.kind === "screen");
    expect(f).toHaveLength(1);
    const face = f[0] as Extract<(typeof f)[number], { kind: "screen" }>;
    expect([face.w, face.d]).toEqual([32, 32]);
    const block = shapeOf("max7219-matrix")!.features.find((x) => x.kind === "box" && x.w === 32 && x.d === 32) as { x: number; y: number; z: number; h: number };
    expect([face.x, face.y, face.z]).toEqual([block.x, block.y, block.z + block.h]);
  });

  it("is in the lit list once a program lights an LED, and out of it when cleared", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const m = b.add("max7219-matrix");
    b.wire([m, "vcc"], [uno, "5v"]);
    b.wire([m, "gnd"], [uno, "gnd1"]);
    b.wire([m, "din"], [uno, "d7"]);
    b.wire([m, "cs"], [uno, "d5"]);
    b.wire([m, "clk"], [uno, "d6"]);
    const board = simModel(b.design, runChecks(b.design), uno);
    const items = benchLayout(b.design);
    const lit = () => litNow(items, board.visuals()).filter((id) => !id.startsWith(uno));
    expect(lit()).toEqual([]);
    const shell = serialMonitor(board, b.design, "en")!;
    shell.run("matrix 1800000000000000");
    expect(matrixDots(board.visuals().get(m)).flatMap((d, i) => (d ? [i] : []))).toEqual([3, 4]);
    expect(lit()).toEqual([m]);
    shell.run("matrix off");
    expect(lit()).toEqual([]);
  });
});

describe("a colour screen on the bench (R198)", () => {
  it("is lit while its backlight is on and the chip awake: from setup() on, on an Uno", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const s = b.add("st7735r-tft-128x160");
    b.wire([s, "vcc"], [uno, "5v"]);
    b.wire([s, "gnd"], [uno, "gnd1"]);
    for (const [pin, at] of [["sck", "d13"], ["mosi", "d11"], ["cs", "d10"], ["dc", "d9"], ["rst", "d8"], ["lite", "d7"]]) b.wire([s, pin], [uno, at]);
    const board = simModel(b.design, runChecks(b.design), uno);
    const items = benchLayout(b.design);
    const lit = () => litNow(items, board.visuals()).filter((id) => !id.startsWith(uno));
    expect(lit()).toEqual([]);
    serialMonitor(board, b.design, "en")!;
    expect(lit()).toEqual([s]);
  });

  it("every screen's shape has one glass with its pixels, and none is taken for a matrix's square face", () => {
    for (const type of ["st7735r-tft-128x160", "st7789-tft-240x240", "gc9a01-tft-round", "ili9341-tft-touch", "ssd1351-oled-128x128"]) {
      const glass = shapeOf(type)!.features.filter((x) => x.kind === "screen");
      expect(glass, type).toHaveLength(1);
      expect((glass[0] as { pixels?: unknown }).pixels, type).toBeTruthy();
    }
  });
});

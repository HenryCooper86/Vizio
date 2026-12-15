// The five SPI colour screens (R198) from the catalog through the checks to
// every console that drives them: the Serial Monitor and its sketch, the
// scripted MicroPython, gpiozero and Hobot.GPIO shells.

import { describe, expect, it } from "vitest";
import { runChecks } from "../checks";
import { readyParts } from "../checks/ready";
import { planConnection } from "../connect/plan";
import { builder } from "../checks/testing";
import { getPart } from "../parts/catalog";
import { defaultSettings, resolvePins } from "../parts/types";
import type { DeviceContext } from "./types";
import { serialMonitor } from "./arduinoShell";
import { consoleSketch } from "./arduinoSketch";
import { SCREEN_TYPES, fillSteps, rectSteps, startSteps, textSteps, type ScreenType } from "./devices/screenMath";
import { spiScreen } from "./devices/spiScreen";
import { simModel } from "./model";
import { pythonRepl } from "./pyRepl";
import { autoplay } from "./autoplay";
import type { SimBoard, SimVisual } from "./types";

type Design = Parameters<typeof runChecks>[0];
const boardOf = (design: Design, id: string): SimBoard => simModel(design, runChecks(design), id);
const screenOf = (board: SimBoard, id: string) => {
  const v = board.visuals().get(id);
  if (v?.kind !== "screen") throw new Error(`no screen visual for ${id}: ${JSON.stringify(v)}`);
  return v as Extract<SimVisual, { kind: "screen" }>;
};
/** A board pin's id by the start of its label (a Pico's "GP18 (pin 24)", a Pi's "GPIO11 (pin 23)"). */
const pinOf = (type: string, label: string): string => {
  const def = getPart(type)!;
  const p = resolvePins(def, defaultSettings(def)).find((x) => x.label === label || x.label.startsWith(`${label} `));
  if (!p) throw new Error(`${type} has no ${label}`);
  return p.id;
};

/** The framebuffer a device ends with after these steps, from a bare device. */
function expected(type: ScreenType, steps: ReturnType<typeof startSteps>): Uint16Array {
  const ctx = { partId: "x", part: { id: "x", type, name: "", x: 0, y: 0, settings: {} }, def: { id: type }, random: () => 0, fixedLevel: () => null, neighbour: () => null };
  const d = spiScreen(type)(ctx as unknown as DeviceContext);
  d.write("rst", { kind: "float" }, 0);
  for (const st of steps) if ("cmd" in st) d.screenCommand!(st.cmd, st.data);
  const v = d.visual(0) as Extract<SimVisual, { kind: "screen" }>;
  return v.pixels.slice();
}

type Rig = { design: Design; board: string; screen: string };

/** An Uno with an ST7789 on its SPI pins (D13 SCK, D11 MOSI), CS D10, DC D9, RST D8. */
function unoRig(type: ScreenType = "st7789-tft-240x240"): Rig {
  const b = builder();
  const uno = b.add("arduino-uno-r3");
  const s = b.add(type);
  const power = type === "st7735r-tft-128x160" || type === "gc9a01-tft-round" ? "vcc" : "vin";
  b.wire([s, power], [uno, "5v"]);
  b.wire([s, "gnd"], [uno, "gnd1"]);
  b.wire([s, "sck"], [uno, "d13"]);
  b.wire([s, "mosi"], [uno, "d11"]);
  b.wire([s, "cs"], [uno, "d10"]);
  b.wire([s, "dc"], [uno, "d9"]);
  b.wire([s, "rst"], [uno, "d8"]);
  if (type === "st7735r-tft-128x160") b.wire([s, "lite"], [uno, "d7"]);
  // The ILI9341 breakout ships in its 8-bit mode: IM1-IM3 to its own 3Vo for SPI (R202).
  if (type === "ili9341-tft-touch") for (const im of ["im1", "im2", "im3"]) b.wire([s, im], [s, "3v3"]);
  return { design: b.design, board: uno, screen: s };
}

describe("the colour screens in the checks", () => {
  it.each(SCREEN_TYPES)("%s on an Uno's SPI pins is clean and ready", (type) => {
    const r = unoRig(type);
    const warnings = runChecks(r.design);
    expect(warnings.map((w) => w.what)).toEqual([]);
    expect(readyParts(r.design, warnings).has(r.screen)).toBe(true);
    expect(boardOf(r.design, r.board).devices.find((d) => d.part.id === r.screen)?.why).toBe(null);
  });
});

describe("the Serial Monitor's screen command (Uno)", () => {
  it("setup() starts the screen and clears it to black: lit, every pixel 0", () => {
    const r = unoRig();
    const board = boardOf(r.design, r.board);
    serialMonitor(board, r.design, "en")!;
    const v = screenOf(board, r.screen);
    expect(v.light).toBe(1);
    expect(v.pixels.every((p) => p === 0)).toBe(true);
  });

  it("fills with a colour word, writes text at the top, draws a box, and says what it wants", () => {
    const r = unoRig();
    const board = boardOf(r.design, r.board);
    const shell = serialMonitor(board, r.design, "en")!;
    expect(shell.run("screen blue")).toEqual(["screen: shown"]);
    expect(screenOf(board, r.screen).pixels.every((p) => p === 0x001f)).toBe(true);
    expect(shell.run("screen text Hi")).toEqual(["screen: shown"]);
    const type = "st7789-tft-240x240";
    const want = expected(type, [...startSteps(type, false), ...fillSteps(type, 0), ...fillSteps(type, 0x001f), ...textSteps(type, "Hi", 0, 0, 0xffff, 0)]);
    expect(screenOf(board, r.screen).pixels).toEqual(want);
    expect(shell.run("screen rect 10 20 30 40 F800")).toEqual(["screen: shown"]);
    const px = screenOf(board, r.screen).pixels;
    expect(px[20 * 240 + 10]).toBe(0xf800);
    expect(px[59 * 240 + 39]).toBe(0xf800);
    expect(px[60 * 240 + 39]).toBe(0x001f);
    for (const bad of ["screen", "screen purple", "screen text", "screen rect 1 2 3 red", "screen rect 1 2 3 4", "screen rect 240 0 1 1 red", "screen rect 0 0 0 1 red"])
      expect(shell.run(bad)[0], bad).toContain("give a colour");
    expect(shell.run("help").join("\n")).toContain("screen blue");
  });

  it("the sketch drives the port with SPI.h only, its font and table in program memory", () => {
    const r = unoRig();
    const { code } = consoleSketch(r.design, r.board, "en")!;
    expect(code).toContain("#include <SPI.h>");
    expect(code).toContain("SPI.begin();");
    expect(code).toContain("const uint8_t SCREEN_FONT[] PROGMEM = {");
    expect(code).toContain("screen_start();");
    expect(code).toContain("screen_fill(0x0000);");
    expect(code).toContain('if (w == "blue") return 0x001F;');
    expect(code).not.toMatch(/Adafruit_(ST77|ILI|GC9|SSD1351)/);
    // Only core libraries.
    for (const inc of code.match(/#include <[^>]+>/g) ?? []) expect(["#include <SPI.h>"]).toContain(inc);
  });

  it("an ESP32 begins SPI on the wired pins", () => {
    const b = builder();
    const esp = b.add("esp32-devkitc");
    const s = b.add("gc9a01-tft-round");
    b.wire([s, "vcc"], [esp, "3v3"]);
    b.wire([s, "gnd"], [esp, "gnd1"]);
    b.wire([s, "sck"], [esp, "gpio18"]);
    b.wire([s, "mosi"], [esp, "gpio23"]);
    b.wire([s, "cs"], [esp, "gpio5"]);
    b.wire([s, "dc"], [esp, "gpio16"]);
    b.wire([s, "rst"], [esp, "gpio17"]);
    expect(runChecks(b.design).map((w) => w.what)).toEqual([]);
    const { code } = consoleSketch(b.design, esp, "en")!;
    expect(code).toMatch(/SPI\.begin\(\w+, -1, \w+\);/);
    const board = boardOf(b.design, esp);
    const shell = serialMonitor(board, b.design, "en")!;
    expect(shell.run("screen 07E0")).toEqual(["screen: shown"]);
    expect(screenOf(board, s).pixels[120 * 240 + 120]).toBe(0x07e0);
    expect(screenOf(board, s).round).toBe(true);
  });
});

describe("the scripted MicroPython on a Pico 2", () => {
  function picoRig(): Rig {
    const b = builder();
    const pico = b.add("pi-pico-2");
    const s = b.add("ssd1351-oled-128x128");
    b.wire([s, "vin"], [pico, pinOf("pi-pico-2", "3V3(OUT)")]);
    b.wire([s, "gnd"], [pico, pinOf("pi-pico-2", "GND")]);
    b.wire([s, "sck"], [pico, pinOf("pi-pico-2", "GP18")]);
    b.wire([s, "mosi"], [pico, pinOf("pi-pico-2", "GP19")]);
    b.wire([s, "cs"], [pico, pinOf("pi-pico-2", "GP17")]);
    b.wire([s, "dc"], [pico, pinOf("pi-pico-2", "GP20")]);
    b.wire([s, "rst"], [pico, pinOf("pi-pico-2", "GP21")]);
    return { design: b.design, board: pico, screen: s };
  }

  it("is clean, and screen_start, screen_fill, screen_rect and screen_text draw what their source sends", () => {
    const r = picoRig();
    expect(runChecks(r.design).map((w) => w.what)).toEqual([]);
    const board = boardOf(r.design, r.board);
    const shell = pythonRepl(board, r.design, "en")!;
    expect(screenOf(board, r.screen).light).toBe(0);
    expect(shell.run("screen_start()")).toEqual([]);
    expect(shell.run("screen_fill(0x001F)")).toEqual([]);
    expect(shell.run('screen_text("Hello", 0, 16)')).toEqual([]);
    expect(shell.run("screen_rect(100, 100, 10, 10, 0xF800)")).toEqual([]);
    const type = "ssd1351-oled-128x128";
    const want = expected(type, [
      ...startSteps(type, false),
      ...fillSteps(type, 0x001f),
      ...textSteps(type, "Hello", 0, 16, 0xffff, 0),
      ...rectSteps(type, 100, 100, 10, 10, 0xf800),
    ]);
    const v = screenOf(board, r.screen);
    expect(v.light).toBe(1);
    expect(v.pixels).toEqual(want);
    const code = shell.code!;
    expect(code).toContain("screen_spi = SPI(0, baudrate=4000000, sck=Pin(");
    expect(code).toContain("def screen_text(text, x=0, y=0, colour=0xFFFF, background=0x0000):");
  });
});

describe.each([
  ["raspberry-pi-5", "ili9341-tft-touch"],
  ["rdk-x5", "st7735r-tft-128x160"],
] as const)("%s's Python drives the %s", (boardType, type) => {
  function rig(): Rig {
    const b = builder();
    const board = b.add(boardType);
    const s = b.add(type);
    const power = type === "st7735r-tft-128x160" ? "vcc" : "vin";
    b.wire([s, power], [board, "pin1"]);
    b.wire([s, "gnd"], [board, "pin6"]);
    b.wire([s, "sck"], [board, "pin23"]);
    b.wire([s, "mosi"], [board, "pin19"]);
    b.wire([s, "cs"], [board, "pin24"]);
    b.wire([s, "dc"], [board, "pin22"]);
    b.wire([s, "rst"], [board, "pin18"]);
    if (type === "st7735r-tft-128x160") b.wire([s, "lite"], [board, "pin16"]);
    // The ILI9341 breakout ships in its 8-bit mode: IM1-IM3 to its own 3Vo for SPI (R202).
    if (type === "ili9341-tft-touch") for (const im of ["im1", "im2", "im3"]) b.wire([s, im], [s, "3v3"]);
    return { design: b.design, board, screen: s };
  }

  it("is clean, simulated, and the helpers light and fill it", () => {
    const r = rig();
    expect(runChecks(r.design).map((w) => w.what)).toEqual([]);
    const board = boardOf(r.design, r.board);
    const shell = pythonRepl(board, r.design, "en")!;
    expect(shell.run("screen_start()")).toEqual([]);
    expect(shell.run("screen_fill(0xFFE0)")).toEqual([]);
    const v = screenOf(board, r.screen);
    expect(v.light).toBe(1);
    expect(v.pixels.every((p) => p === 0xffe0)).toBe(true);
    const code = shell.code!;
    expect(code).toContain("import spidev");
    expect(code).toContain("def screen_fill(colour):");
  });
});

describe("the console plays the starter program on a screen by itself (autoplay)", () => {
  const lines = (steps: ReturnType<NonNullable<ReturnType<typeof autoplay>>["turn"]>) => steps.flatMap((x) => ("line" in x ? [x.line] : []));

  it("on an Uno: the Serial Monitor's own screen command, filled once, a line each turn, and every line draws", () => {
    const r = unoRig();
    const board = boardOf(r.design, r.board);
    const shell = serialMonitor(board, r.design, "en")!;
    const tl = autoplay(r.design, r.board, shell.code ?? "", "en")!;
    expect(lines(tl.start)).toContain("screen 0010");
    expect(lines(tl.turn(2))).toEqual(["screen text Hello! 2"]);
    for (const l of [...lines(tl.start), ...lines(tl.turn(1))]) expect(shell.run(l), l).toEqual(["screen: shown"]);
    expect(screenOf(board, r.screen).pixels[239 * 240 + 239]).toBe(0x0010);
  });

  it("in Python: the console's screen helpers, and they run", () => {
    const b = builder();
    const pi = b.add("raspberry-pi-5");
    const s = b.add("st7789-tft-240x240");
    b.wire([s, "vin"], [pi, "pin1"]);
    b.wire([s, "gnd"], [pi, "pin6"]);
    b.wire([s, "sck"], [pi, "pin23"]);
    b.wire([s, "mosi"], [pi, "pin19"]);
    b.wire([s, "cs"], [pi, "pin24"]);
    b.wire([s, "dc"], [pi, "pin22"]);
    const board = boardOf(b.design, pi);
    const shell = pythonRepl(board, b.design, "en")!;
    const tl = autoplay(b.design, pi, shell.code!, "en")!;
    expect(lines(tl.start)).toEqual(expect.arrayContaining(["screen_start()", "screen_fill(0x0010)"]));
    expect(lines(tl.turn(3))).toEqual(['screen_text("Hello! 3", 0, 0, 0xFFFF, 0x0010)']);
    for (const l of [...lines(tl.start), ...lines(tl.turn(1))]) expect(shell.run(l), l).toEqual([]);
    expect(screenOf(board, s).light).toBe(1);
    expect(screenOf(board, s).pixels[239 * 240 + 239]).toBe(0x0010);
    // CS on GPIO8 is CE0: the helper opens the port on it and leaves the pin to the driver.
    expect(shell.code).toContain("screen_spi.open(0, 0)");
    expect(shell.code).not.toContain("screen_cs");
    expect(shell.code).not.toMatch(/tftcs\.value/);
  });
});

describe("the ILI9341 breakout's interface pins (R202)", () => {
  /** An ESP32 with the screen on its SPI pins; `im` says what IM1-IM3 do. */
  function esp(im: "none" | "3vo" | "joined" | "jumpers") {
    const b = builder();
    const board = b.add("esp32-devkitc");
    const s = b.add("ili9341-tft-touch", im === "jumpers" ? { spiJumpers: true } : {});
    b.wire([s, "vin"], [board, "3v3"]);
    b.wire([s, "gnd"], [board, "gnd1"]);
    b.wire([s, "sck"], [board, "gpio18"]);
    b.wire([s, "mosi"], [board, "gpio23"]);
    b.wire([s, "cs"], [board, "gpio5"]);
    b.wire([s, "dc"], [board, "gpio17"]);
    if (im === "3vo") for (const p of ["im1", "im2", "im3"]) b.wire([s, p], [s, "3v3"]);
    if (im === "joined") {
      b.wire([s, "im1"], [s, "im2"]);
      b.wire([s, "im2"], [s, "im3"]);
    }
    const w = runChecks(b.design);
    return { rules: w.map((x) => x.rule), ready: readyParts(b.design, w).has(s), fix: w.map((x) => x.fix) };
  }

  it("as shipped (8-bit mode) is unfinished, and not simulated, until IM1-IM3 are high", () => {
    const r = esp("none");
    expect(r.rules).toEqual(["unfinished"]);
    expect(r.ready).toBe(false);
    expect(r.fix[0]).toContain("Close the IM1, IM2 and IM3 jumpers on the back (never IM0)");
  });

  it("is ready with IM1-IM3 on its own 3Vo, as Adafruit wires them, or with the jumpers closed", () => {
    expect(esp("3vo")).toMatchObject({ rules: [], ready: true });
    expect(esp("jumpers")).toMatchObject({ rules: [], ready: true });
  });

  it("stays unfinished with IM1-IM3 only joined to each other: the board's pull-downs hold them low", () => {
    expect(esp("joined").rules).toEqual(["unfinished"]);
  });

  it("warns about 5 V on IM1-IM3, which go straight to the controller", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const s = b.add("ili9341-tft-touch");
    b.wire([s, "vin"], [uno, "5v"]);
    b.wire([s, "gnd"], [uno, "gnd1"]);
    for (const p of ["im1", "im2", "im3"]) b.wire([s, p], [uno, "5v"]);
    expect(runChecks(b.design).map((w) => w.rule)).toContain("power-wrong-place");
  });
});

describe("Connect it for me and the ILI9341's IM1-IM3 (R202)", () => {
  it("wires them to the screen's own 3Vo, not to board pins", () => {
    for (const type of ["arduino-uno-r3", "esp32-devkitc", "pi-pico-2", "raspberry-pi-5"]) {
      const b = builder();
      b.add(type);
      const s = b.add("ili9341-tft-touch");
      const plan = planConnection(b.design, s);
      expect(plan.ok, type).toBe(true);
      if (!plan.ok) continue;
      const im = plan.wires.filter((w) => /^im/.test(w.from.pin)).map((w) => [w.from.pin, w.to.part === s ? w.to.pin : "board"]);
      expect(im, type).toEqual([["im3", "3v3"], ["im2", "3v3"], ["im1", "3v3"]]);
      expect(plan.complete, type).toBe(true);
    }
  });
});

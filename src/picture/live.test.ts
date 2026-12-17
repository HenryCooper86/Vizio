// The live picture's pure parts (R214): which controls a part has and where,
// what a hand's drag means, and what the console's visuals light and draw.

import { describe, expect, it } from "vitest";
import { CATALOG } from "../parts/catalog";
import { shapeBounds } from "../parts/shapes";
import { shapeOf } from "../parts/shapeData";
import { FONT_8X8 } from "../sim/devices/screenMath";
import { deviceFactory } from "../sim/devices";
import {
  angleOf, controlsOf, controlState, movingOf, POT_TRAVEL, stickAt, sweep, turnBy, unturn,
} from "./controls";
import { hornTurn, inkRuns, LCD, lcdDots, litLeds, liveKey, oledRuns, runsPath, screensOf, textRuns } from "./liveLook";

const shape = (type: string) => shapeOf(type)!;
const kinds = (type: string) => controlsOf(type, shapeOf(type)).map((c) => `${c.kind}:${c.label ?? c.id}`);

describe("a part's controls", () => {
  it("every part the console lets a hand work has one of its own", () => {
    const worked = ["push-button-6mm", "limit-switch", "joystick-ky023", "potentiometer-10k", "rotary-encoder-ky040"];
    for (const type of worked) expect(deviceFactory(type), type).not.toBeNull();
    expect(kinds("push-button-6mm")).toEqual(["button:button"]);
    expect(kinds("limit-switch")).toEqual(["lever:lever"]);
    expect(kinds("joystick-ky023")).toEqual(["stick:stick"]);
    expect(kinds("potentiometer-10k")).toEqual(["knob:knob"]);
    expect(kinds("rotary-encoder-ky040")).toEqual(["encoder:encoder"]);
  });

  it("a board's reset button is found by the label printed by it, and comes first", () => {
    expect(kinds("arduino-uno-r3")).toEqual(["reset:RESET"]);
    expect(kinds("arduino-nano")).toEqual(["reset:RESET"]);
    expect(kinds("arduino-mega-2560-r3")).toEqual(["reset:RESET"]);
    expect(kinds("esp32-devkitc")).toEqual(["reset:EN", "onboard:BOOT"]);
    expect(kinds("esp32-s3-devkitc-1")).toEqual(["reset:RST", "onboard:BOOT"]);
    expect(kinds("esp32-c3-devkitm-1")).toEqual(["reset:RST", "onboard:Boot"]);
    expect(kinds("pi-pico-2")).toEqual(["onboard:BOOTSEL"]);
    expect(kinds("pi-pico-w")).toEqual(["onboard:BOOTSEL"]);
  });

  it("each control lies on its part, and what it moves is drawn by the part", () => {
    for (const def of CATALOG) {
      const s = shapeOf(def.id);
      if (!s) continue;
      const [bx0, by0, bx1, by1] = shapeBounds(s);
      for (const c of controlsOf(def.id, s)) {
        const [x0, y0, x1, y1] = c.hit.kind === "circle" ? [c.hit.x - c.hit.r, c.hit.y - c.hit.r, c.hit.x + c.hit.r, c.hit.y + c.hit.r] : [c.hit.x, c.hit.y, c.hit.x + c.hit.w, c.hit.y + c.hit.d];
        expect(x0, `${def.id} ${c.id}`).toBeGreaterThanOrEqual(bx0 - 0.01);
        expect(y0, `${def.id} ${c.id}`).toBeGreaterThanOrEqual(by0 - 0.01);
        expect(x1, `${def.id} ${c.id}`).toBeLessThanOrEqual(bx1 + 0.01);
        expect(y1, `${def.id} ${c.id}`).toBeLessThanOrEqual(by1 + 0.01);
        for (const i of c.moving) expect(s.features[i], `${def.id} ${i}`).toBeDefined();
      }
    }
    // The joystick's cap and what stands under it tilt; the encoder's mark turns.
    expect(controlsOf("joystick-ky023", shape("joystick-ky023"))[0].moving.length).toBeGreaterThan(0);
    expect(controlsOf("rotary-encoder-ky040", shape("rotary-encoder-ky040"))[0].moving).toHaveLength(1);
  });

  it("the features the live layer draws instead are the same array each time, so the still drawing is not drawn again", () => {
    const s = shape("sg90");
    expect(movingOf("sg90", s)).toBe(movingOf("sg90", s));
    expect(movingOf("sg90", s).length).toBeGreaterThan(0);
    expect(movingOf("pi-pico-2", shape("pi-pico-2"))).toEqual([]);
  });
});

describe("what a hand does", () => {
  it("a control reads the console, unless a hand holds it", () => {
    expect(controlState("button", undefined, undefined)).toEqual({ pressed: false, stick: { x: 0, y: 0 }, turn: 50, position: 0 });
    expect(controlState("button", { kind: "button", pressed: true }, undefined).pressed).toBe(true);
    expect(controlState("knob", { kind: "knob", turn: 20 }, { turn: 70 }).turn).toBe(70);
    expect(controlState("knob", { kind: "knob", turn: 20 }, undefined).turn).toBe(20);
    expect(controlState("stick", { kind: "stick", x: 10, y: -20, pressed: false }, undefined).stick).toEqual({ x: 10, y: -20 });
  });

  it("a drag on a turned part is read in the part's own frame", () => {
    expect(unturn(1, 0, 0)).toEqual({ x: 1, y: 0 });
    // Drawn a quarter turn clockwise: the part's right points down the screen.
    expect(unturn(0, 1, 1)).toEqual({ x: 1, y: 0 });
    expect(unturn(-1, 0, 2)).toEqual({ x: 1, y: 0 });
    expect(unturn(0, -1, 3)).toEqual({ x: 1, y: 0 });
  });

  it("the stick: right and up are positive, and it stops at its ends", () => {
    expect(stickAt(0, 0)).toEqual({ x: 0, y: 0 });
    expect(stickAt(0.4, -0.4)).toEqual({ x: 50, y: 50 });
    expect(stickAt(3, 3)).toEqual({ x: 100, y: -100 });
  });

  it("a knob turns the short way round and stops at the ends of its travel", () => {
    expect(sweep(170, -170)).toBe(20);
    expect(sweep(-170, 170)).toBe(-20);
    expect(angleOf(0, 1)).toBe(90);
    expect(turnBy(50, POT_TRAVEL / 2)).toBe(100);
    expect(turnBy(50, POT_TRAVEL)).toBe(100);
    expect(turnBy(50, -POT_TRAVEL)).toBe(0);
    expect(turnBy(50, 30)).toBe(60);
  });
});

describe("what the console's visuals show", () => {
  it("an OLED draws MicroPython's own glyphs, 8 x 8 in each 16-pixel row", () => {
    const { w, h, runs } = oledRuns(["A"], "ssd1306-oled-i2c");
    expect([w, h]).toEqual([128, 64]);
    const lit = new Set(runs.flatMap(([x, y, n]) => Array.from({ length: n }, (_, i) => `${x + i},${y}`)));
    for (let col = 0; col < 8; col++)
      for (let row = 0; row < 8; row++) expect(lit.has(`${col},${row + 4}`)).toBe((((FONT_8X8[(65 - 32) * 8 + col] ?? 0) >> row) & 1) === 1);
    expect(oledRuns([], "ssd1306-oled-i2c").runs).toEqual([]);
    // The 0.91 inch screen is 128 x 32.
    expect(oledRuns(["x"], "ssd1306-oled-128x32-i2c").h).toBe(32);
  });

  it("the LCD's characters are cells of 5 x 8 dots, two lines of sixteen", () => {
    const dots = lcdDots(["H".repeat(20), "i", "dropped"]);
    expect(Math.max(...dots.map((d) => d[0]))).toBe(LCD.columns - 1);
    expect(Math.max(...dots.map((d) => d[1]))).toBe(1);
    expect(dots.every(([, , x, y]) => x < LCD.dotsX && y < LCD.dotsY)).toBe(true);
    expect(lcdDots([" "])).toEqual([]);
  });

  it("text runs and paths are made of whole pixels", () => {
    expect(textRuns("", 0, 0, 40)).toEqual([]);
    const runs = textRuns("I", 16, 8, 40);
    expect(runs.every(([x, y]) => x >= 16 && y >= 8 && y < 16)).toBe(true);
    expect(runsPath([[0, 0, 2]], 1, 1, 1)).toBe("M0 0h2v1h-2Z");
  });

  it("an LED lights only from what drives it", () => {
    const led = shape("led-5mm");
    expect(litLeds("led-5mm", led, { kind: "led", brightness: 0 })).toEqual([]);
    expect(litLeds("led-5mm", led, { kind: "led", brightness: 0.5 })).toHaveLength(1);
    expect(litLeds("led-5mm", led, undefined)).toEqual([]);
    // The Uno: the power LED and the LED on D13 by its pin; its TX and RX LEDs have none, and stay dark.
    const uno = shape("arduino-uno-r3");
    const off = litLeds("arduino-uno-r3", uno, { kind: "board", pins: {} });
    expect(off).toHaveLength(1);
    const on = litLeds("arduino-uno-r3", uno, { kind: "board", pins: { d13: { kind: "out", level: 1 } } });
    expect(on).toHaveLength(2);
    expect(on.map((l) => uno.features[l.index]).every((f) => f.kind === "led" && (f.pin === "power" || f.pin === "d13"))).toBe(true);
  });

  it("an addressable ring takes its colours in order", () => {
    const ring = shape("neopixel-ring-16");
    const colours = Array.from({ length: 16 }, (_, i) => (i === 2 ? [255, 0, 0] : [0, 0, 0]) as [number, number, number]);
    const lit = litLeds("neopixel-ring-16", ring, { kind: "pixels", colours });
    expect(lit).toHaveLength(1);
    expect(lit[0].colour).toBe("#ff0000");
    expect(lit[0].index).toBe(ring.features.map((f, i) => (f.kind === "led" ? i : -1)).filter((i) => i >= 0)[2]);
  });

  it("a servo's horn turns from the drawing's place: 90° on a hobby servo, 180° on a bus servo", () => {
    expect(hornTurn({ kind: "servo", angle: 90 })).toBe(0);
    expect(hornTurn({ kind: "servo", angle: 0 })).toBe(-90);
    expect(hornTurn({ kind: "busServo", angle: 180, id: 1 })).toBe(0);
    expect(hornTurn({ kind: "led", brightness: 1 })).toBeNull();
  });

  it("a colour screen's key moves only with its picture's version", () => {
    const px = new Uint16Array(4);
    const a = liveKey({ kind: "screen", width: 2, height: 2, pixels: px, version: 1, light: true, round: false } as never);
    const b = liveKey({ kind: "screen", width: 2, height: 2, pixels: new Uint16Array(4).fill(7), version: 1, light: true, round: false } as never);
    expect(a).toBe(b);
    expect(liveKey({ kind: "screen", width: 2, height: 2, pixels: px, version: 2, light: true, round: false } as never)).not.toBe(a);
  });

  it("the e-paper is keyed by its refreshes, never by reading its ink, and its ink is drawn as runs of one shade", () => {
    const ink = new Array(50 * 25).fill(0);
    const a = liveKey({ kind: "epaper", busy: false, cols: 50, ink, refreshes: 1 });
    expect(a.length).toBeLessThan(40);
    expect(liveKey({ kind: "epaper", busy: false, cols: 50, ink: ink.map(() => 1), refreshes: 1 })).toBe(a);
    expect(liveKey({ kind: "epaper", busy: false, cols: 50, ink, refreshes: 2 })).not.toBe(a);
    // A row: two black, one grey, a white gap, three black; the next row all black.
    const runs = inkRuns([1, 1, 0.5, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1], 7);
    expect(runs.get(1)).toEqual([[0, 0, 2], [4, 0, 3], [0, 1, 7]]);
    expect(runs.get(0.5)).toEqual([[2, 0, 1]]);
    expect(runs.has(0)).toBe(false);
  });

  it("every screen of a part is found, left to right", () => {
    for (const def of CATALOG) {
      const s = shapeOf(def.id);
      if (!s) continue;
      const xs = screensOf(s).map((x) => x.f.x);
      expect(xs).toEqual([...xs].sort((a, b) => a - b));
    }
    expect(screensOf(shape("ssd1306-oled-i2c"))).toHaveLength(1);
  });
});

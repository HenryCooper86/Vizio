// One drawing of each display (R215): the steps for every visual kind, the
// Picture view spelling them as SVG, and the bench's canvas painter painting
// the very same steps.

import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { addPart } from "../design/commands";
import { newDesign } from "../design/schema";
import { shapeOf } from "../parts/shapeData";
import type { Feature } from "../parts/shapes";
import type { SimVisual } from "../sim/types";
import { glassCanvasSize, glassOf, idleGlass, isMatrixFace, paintGlass, type Glass, type GlassContext, type GlassStep } from "./glass";
import { screensOf } from "./liveLook";
import { pictureModel } from "./model";
import { PartLive } from "./PartLive";

type Screen = Extract<Feature, { kind: "screen" }>;
const glassOfType = (type: string, k = 0): Screen => screensOf(shapeOf(type)!)[k].f;

const VISUALS: [string, SimVisual][] = [
  ["ssd1306-oled-i2c", { kind: "oled", lines: ["Hello", "42"] }],
  ["lcd-1602-i2c", { kind: "oled", lines: ["LCD line", "two"] }],
  ["max7219-matrix", { kind: "matrix", rows: [0x81, 0x42, 0x24, 0x18, 0x18, 0x24, 0x42, 0x81] }],
  ["tm1637-display", { kind: "digits", cells: [0x3f, 0x06, 0x5b, 0x4f | 0x80], segments: 7, level: 0.8 }],
  ["epaper-2in13-v4", { kind: "epaper", busy: false, cols: 4, ink: [0, 1, 1, 0, 0.5, 0.5, 0, 1], refreshes: 2 }],
  ["st7789-tft-240x240", { kind: "screen", width: 240, height: 240, round: false, light: 1, pixels: new Uint16Array(240 * 240).fill(0xf800), version: 3 }],
  ["micro-oled-hdmi-kit", { kind: "hdmi", width: 1920, height: 1080, lines: ["hello hdmi"] }],
];

const paths = (g: Glass, fill?: string) => g.steps.filter((s): s is Extract<GlassStep, { kind: "path" }> => s.kind === "path" && (!fill || s.fill === fill));

describe("each display's steps", () => {
  it("every kind is drawn over a background that fills its glass, and says what it shows", () => {
    const kinds = new Set<string>();
    for (const [type, v] of VISUALS) {
      const f = glassOfType(type);
      const g = glassOf(type, f, v)!;
      expect(g, type).not.toBeNull();
      kinds.add(g.kind);
      expect([g.w, g.d]).toEqual([f.w, f.d]);
      expect(g.steps.some((s) => s.kind === "rect" && s.x === 0 && s.y === 0 && s.w === f.w && s.h === f.d), type).toBe(true);
      expect(g.data["data-live-screen"]).toBe(g.kind);
    }
    expect([...kinds].sort()).toEqual(["colour", "digits", "epaper", "hdmi", "lcd", "matrix", "oled"]);
  });

  it("text screens light their pixels with a bloom under them; the LCD's dots are dark on its backlight", () => {
    const oled = glassOf("ssd1306-oled-i2c", glassOfType("ssd1306-oled-i2c"), { kind: "oled", lines: ["Hi"] })!;
    const lit = paths(oled, "#eef8ff");
    expect(lit.map((s) => s.haze)).toEqual(["bloom", undefined]);
    expect(lit[0].d).toBe(lit[1].d);
    expect(oled.light!.level).toBeGreaterThan(0);
    const blank = glassOf("ssd1306-oled-i2c", glassOfType("ssd1306-oled-i2c"), { kind: "oled", lines: [] })!;
    expect(paths(blank, "#eef8ff")).toEqual([]);
    expect(blank.light!.level).toBe(0);
    const lcd = glassOf("lcd-1602-i2c", glassOfType("lcd-1602-i2c"), { kind: "oled", lines: ["A"] })!;
    expect(lcd.kind).toBe("lcd");
    expect(paths(lcd, "#1a2806")).toHaveLength(1);
  });

  it("the matrix lights its lit LEDs only, and its dark face is the same drawing with none lit", () => {
    const f = glassOfType("max7219-matrix");
    expect(isMatrixFace(f)).toBe(true);
    const g = glassOf("max7219-matrix", f, { kind: "matrix", rows: [0xff, 0, 0, 0, 0, 0, 0, 0] })!;
    expect(g.data["data-live-lit"]).toBe(8);
    expect(paths(g, "#ff5a3c")[0].d.match(/M/g)).toHaveLength(8);
    const idle = idleGlass(f)!;
    expect(idle.data["data-live-lit"]).toBe(0);
    expect(paths(idle, "#ff5a3c")).toEqual([]);
    // Any other glass has no face of its own when dark.
    expect(idleGlass(glassOfType("ssd1306-oled-i2c"))).toBeNull();
  });

  it("digits at level 0 light nothing; a backpack's two glasses share its four digits", () => {
    const f = glassOfType("tm1637-display");
    const off = glassOf("tm1637-display", f, { kind: "digits", cells: [0x7f, 0x7f], segments: 7, level: 0 })!;
    expect(off.steps.filter((s) => s.kind === "stroke" && s.haze)).toEqual([]);
    const strokes = (g: Glass) => g.steps.filter((s): s is Extract<GlassStep, { kind: "stroke" }> => s.kind === "stroke" && s.haze === "glow");
    const v: SimVisual = { kind: "digits", cells: [0x06, 0, 0, 0x06], segments: 14, level: 1 };
    const left = glassOf("ht16k33-alphanumeric", glassOfType("ht16k33-alphanumeric", 0), v, 0, 2)!;
    const right = glassOf("ht16k33-alphanumeric", glassOfType("ht16k33-alphanumeric", 1), v, 1, 2)!;
    // "1" is two segments: the left glass has its first digit's, the right its last's.
    expect(strokes(left)[0].d.match(/M/g)).toHaveLength(2);
    expect(strokes(right)[0].d.match(/M/g)).toHaveLength(2);
  });

  it("the e-paper is ink on paper, with no light of its own; a colour screen shows its picture only while lit", () => {
    const paper = glassOf("epaper-2in13-v4", glassOfType("epaper-2in13-v4"), VISUALS[4][1])!;
    expect(paper.light).toBeNull();
    expect(paths(paper).map((p) => p.opacity).sort()).toEqual([0.5, 1]);
    const f = glassOfType("st7789-tft-240x240");
    const on = glassOf("st7789-tft-240x240", f, VISUALS[5][1])!;
    expect(on.steps.filter((s) => s.kind === "picture")).toHaveLength(1);
    const dark = glassOf("st7789-tft-240x240", f, { ...(VISUALS[5][1] as Extract<SimVisual, { kind: "screen" }>), light: 0 })!;
    expect(dark.steps.filter((s) => s.kind === "picture")).toEqual([]);
    expect(dark.light).toBeNull();
  });
});

describe("the Picture view spells the same steps", () => {
  it("every path of an OLED's and a matrix's glass is in its live drawing", () => {
    for (const [type, v] of [VISUALS[0], VISUALS[2]]) {
      const r = addPart(newDesign("Glass"), type, { x: 0, y: 0 });
      const part = pictureModel(r.design).parts[0];
      const view = render(
        <svg>
          <PartLive part={part} v={v} vkey="k" hkey="" controls={[]} held={new Map()} paper="#ffffff" />
        </svg>,
      );
      const drawn = [...view.container.querySelectorAll("path")].map((p) => p.getAttribute("d"));
      const g = glassOf(type, glassOfType(type), v)!;
      for (const s of paths(g)) expect(drawn, type).toContain(s.d);
      view.unmount();
    }
  });
});

describe("the bench's painter", () => {
  afterEach(() => vi.unstubAllGlobals());

  /** A 2D context that writes down what it is asked to do. */
  function fakeContext(width: number, height: number, filters = true) {
    const calls: string[] = [];
    const ctx = {
      canvas: { width, height },
      fillStyle: "" as GlassContext["fillStyle"],
      strokeStyle: "" as GlassContext["strokeStyle"],
      globalAlpha: 1,
      lineWidth: 1,
      lineCap: "butt" as CanvasLineCap,
      filter: (filters ? "none" : undefined) as string | undefined,
      shadowBlur: 0,
      shadowColor: "transparent",
      shadowOffsetX: 0,
      shadowOffsetY: 0,
      imageSmoothingEnabled: true,
      setTransform: (...a: number[]) => calls.push(`transform ${a.map((n) => Math.round(n * 100) / 100).join(",")}`),
      fillRect: (x: number, y: number, w: number, h: number) => calls.push(`fillRect ${ctx.fillStyle} ${ctx.globalAlpha} ${ctx.filter} ${[x, y, w, h].join(",")}`),
      fill: (p?: { d: string }) => calls.push(`fill ${ctx.fillStyle} ${ctx.globalAlpha} ${ctx.filter} ${p?.d ?? "arc"}${ctx.shadowBlur ? ` shadow ${ctx.shadowColor} ${Math.round(ctx.shadowBlur * 100) / 100} ${ctx.shadowOffsetX}` : ""}`),
      stroke: (p: { d: string }) => calls.push(`stroke ${ctx.strokeStyle} ${ctx.lineWidth} ${ctx.filter} ${p.d}${ctx.shadowBlur ? ` shadow ${ctx.shadowColor} ${Math.round(ctx.shadowBlur * 100) / 100} ${ctx.shadowOffsetX}` : ""}`),
      beginPath: () => calls.push("beginPath"),
      arc: () => calls.push("arc"),
      drawImage: () => calls.push(`drawImage smoothing=${ctx.imageSmoothingEnabled}`),
      putImageData: (d: { width: number; height: number }) => calls.push(`putImageData ${d.width}x${d.height}`),
      clearRect: () => calls.push("clearRect"),
    };
    return { ctx: ctx as unknown as GlassContext, calls };
  }
  const stubs = () => {
    vi.stubGlobal("Path2D", class {
      constructor(readonly d: string) {}
    });
    vi.stubGlobal("ImageData", class {
      constructor(readonly data: Uint8ClampedArray, readonly width: number, readonly height: number) {}
    });
  };

  it("paints every step of the glass, in order, scaled to the canvas, a haze as a blur of the same reach", () => {
    stubs();
    const [type, v] = VISUALS[0];
    const f = glassOfType(type);
    const [w, h] = glassCanvasSize(f);
    const { ctx, calls } = fakeContext(w, h);
    const g = glassOf(type, f, v)!;
    paintGlass(ctx, g);
    // The dark glass first, then each step.
    expect(calls[1]).toMatch(/^fillRect #020305 1 none 0,0,/);
    const filled = calls.filter((c) => c.startsWith("fill "));
    expect(filled).toHaveLength(paths(g).length);
    for (const s of paths(g)) expect(filled.some((c) => c.endsWith(s.d))).toBe(true);
    const bloom = calls.find((c) => c.startsWith("fill #eef8ff 0.7 blur("))!;
    const px = Number(/blur\(([\d.]+)px\)/.exec(bloom)![1]);
    expect(px).toBeCloseTo((0.22 * (w / f.w + h / f.d)) / 2, 2);
  });

  it("paints nothing but dark glass for none, and a colour screen's own pixels unsmoothed", () => {
    stubs();
    const dark = fakeContext(64, 32);
    paintGlass(dark.ctx, null);
    expect(dark.calls.filter((c) => c.startsWith("fill"))).toEqual(["fillRect #020305 1 none 0,0,64,32"]);
    const f = glassOfType("st7789-tft-240x240");
    const [w, h] = glassCanvasSize(f);
    // Whole canvas pixels to each of the screen's own.
    expect(w % f.pixels!.w).toBe(0);
    expect(h % f.pixels!.h).toBe(0);
    const big = fakeContext(w, h);
    const pad = fakeContext(f.pixels!.w, f.pixels!.h);
    paintGlass(big.ctx, glassOf("st7789-tft-240x240", f, VISUALS[5][1]), () => ({ ctx: pad.ctx, image: {} as CanvasImageSource }));
    expect(pad.calls).toContain(`putImageData ${f.pixels!.w}x${f.pixels!.h}`);
    expect(big.calls).toContain("drawImage smoothing=false");
  });

  it("without canvas filters, a haze is a shape's shadow, blurred as much, where the shape belongs; the sharp shape itself is off the canvas", () => {
    stubs();
    const [type, v] = VISUALS[0];
    const f = glassOfType(type);
    const [w, h] = glassCanvasSize(f);
    const { ctx, calls } = fakeContext(w, h, false);
    const g = glassOf(type, f, v)!;
    paintGlass(ctx, g);
    const away = 2 * (w + h);
    const bloom = calls.findIndex((c) => c.startsWith("fill #eef8ff 0.7"));
    const px = (0.22 * (w / f.w + h / f.d)) / 2;
    expect(calls[bloom]).toContain(`shadow #eef8ff ${Math.round(2 * Math.round(px * 1000) / 1000 * 100) / 100} ${away}`);
    // Drawn away by as much as its shadow is thrown back.
    expect(calls[bloom - 1]).toBe(`transform ${[w / f.w, 0, 0, h / f.d, -away, 0].map((n) => Math.round(n * 100) / 100).join(",")}`);
    // The sharp pixels after it are drawn in place, with no shadow.
    const sharp = calls.slice(bloom + 1).find((c) => c.startsWith("fill #eef8ff 1"))!;
    expect(sharp).not.toContain("shadow");
    // Nothing is left shadowed at the end.
    expect(ctx.shadowBlur).toBe(0);
    expect(ctx.filter).toBeUndefined();
  });
});

import { describe, expect, it } from "vitest";
import { builder } from "../checks/testing";
import { EXAMPLES } from "../examples";
import { BODIES } from "../parts/bodies";
import { benchLayout, enclosable, GAP, ledCount, lookOf } from "./layout";

const overlap = (a: { x: number; y: number; size: number[] }, b: { x: number; y: number; size: number[] }) =>
  a.x < b.x + b.size[0] && b.x < a.x + a.size[0] && a.y < b.y + b.size[1] && b.y < a.y + a.size[1];

describe("benchLayout (R165)", () => {
  it("lays out the Uno including its USB overhang and identifies the LED", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3", { usb: true });
    const led = b.add("led-5mm");
    const items = benchLayout(b.design);
    const board = items.find((i) => i.part.id === uno)!;
    expect(board.look).toBe("board");
    expect(board.body).toBe(BODIES["arduino-uno-r3"]);
    // The outline plus the USB-B's 6.34 mm past the left edge.
    expect(board.size[0]).toBeCloseTo(68.58 + 6.34, 2);
    expect(items.find((i) => i.part.id === led)!.look).toBe("led");
    expect(lookOf("hc-sr04")).toBe("block");
  });

  it("draws a part with a shape at its documented size (R169): the HC-SR04 is 45 × 20 × 15 mm, the Nano stands on its 8.5 mm pins", () => {
    const b = builder();
    const sonar = b.add("hc-sr04");
    const nano = b.add("arduino-nano");
    const items = benchLayout(b.design);
    const s = items.find((i) => i.part.id === sonar)!;
    expect(s.shape).not.toBeNull();
    expect(s.size.map((v) => Math.round(v))).toEqual([45, 20, 15]);
    const n = items.find((i) => i.part.id === nano)!;
    expect(n.lift).toBe(8.5);
    expect(n.size[2]).toBeCloseTo(18.6, 1); // the datasheet's 18.6 over all
  });

  it("raises underside components off the desk and includes them in the height", () => {
    const b = builder();
    const poe = b.add("rdk-x5-poe-module");
    const pir = b.add("pir-hc-sr501");
    const items = benchLayout(b.design);
    expect(items.find((i) => i.part.id === poe)!.lift).toBeCloseTo(7.4);
    expect(items.find((i) => i.part.id === pir)!.size[2]).toBeCloseTo(23);
  });

  it("never overlaps two parts, in any example", () => {
    for (const ex of EXAMPLES) {
      const items = benchLayout(ex.build("en"));
      for (let i = 0; i < items.length; i++)
        for (let j = i + 1; j < items.length; j++) expect(overlap(items[i], items[j]), `${ex.id}: ${items[i].part.name} / ${items[j].part.name}`).toBe(false);
    }
  });

  it("never lets a part's pin plate (R194) meet another part or plate, in any example", () => {
    type R = { x: number; y: number; size: number[] };
    for (const ex of EXAMPLES) {
      const items = benchLayout(ex.build("en"));
      const rects: [string, R][] = items.flatMap((i) => [
        [i.part.name, i] as [string, R],
        ...(i.plate ? [[`${i.part.name} plate`, { x: i.plate.x, y: i.plate.y, size: [i.plate.w, i.plate.d] }] as [string, R]] : []),
      ]);
      for (let i = 0; i < rects.length; i++)
        for (let j = i + 1; j < rects.length; j++) expect(overlap(rects[i][1], rects[j][1]), `${ex.id}: ${rects[i][0]} / ${rects[j][0]}`).toBe(false);
    }
  });

  it("keeps the diagram's reading order along a row", () => {
    const b = builder();
    const right = b.add("hc-sr04");
    const left = b.add("hc-sr04");
    const design = { ...b.design, parts: b.design.parts.map((p) => (p.id === right ? { ...p, x: 600, y: 0 } : { ...p, x: 0, y: 0 })) };
    const items = benchLayout(design);
    const xr = items.find((i) => i.part.id === right)!.x;
    const xl = items.find((i) => i.part.id === left)!.x;
    expect(xl).toBeLessThan(xr);
    expect(xr - xl).toBeGreaterThanOrEqual(GAP);
  });

  it("lists the boards that can be enclosed and counts the LEDs", () => {
    const b = builder();
    const nano = b.add("arduino-nano");
    b.add("raspberry-pi-5");
    b.add("led-5mm");
    b.add("led-5mm");
    expect(enclosable(b.design).map((p) => p.id)).toEqual([nano]);
    expect(ledCount(b.design)).toBe(2);
  });
});

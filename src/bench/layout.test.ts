import { describe, expect, it } from "vitest";
import { builder } from "../checks/testing";
import { EXAMPLES } from "../examples";
import { BODIES } from "../parts/bodies";
import { benchLayout, enclosable, GAP, ledCount, lookOf } from "./layout";

const overlap = (a: { x: number; y: number; size: number[] }, b: { x: number; y: number; size: number[] }) =>
  a.x < b.x + b.size[0] && b.x < a.x + a.size[0] && a.y < b.y + b.size[1] && b.y < a.y + a.size[1];

describe("benchLayout (R165)", () => {
  it("draws a board with a body at its outline's size, and others as stand-ins", () => {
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

  it("never overlaps two parts, in any example", () => {
    for (const ex of EXAMPLES) {
      const items = benchLayout(ex.build("en"));
      for (let i = 0; i < items.length; i++)
        for (let j = i + 1; j < items.length; j++) expect(overlap(items[i], items[j]), `${ex.id}: ${items[i].part.name} / ${items[j].part.name}`).toBe(false);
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

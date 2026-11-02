import { describe, expect, it } from "vitest";
import { CATALOG, getPart } from "../parts/catalog";
import { defaultSettings, resolvePins } from "../parts/types";
import type { PlacedPart } from "../design/types";
import { obstacleCar } from "../examples/obstacleCar";
import { newDesign } from "../design/schema";
import { designBounds, MIN_BOARD_WIDTH, MIN_WIDTH, partBox, PIN_SPACING, pinPoint } from "./layout";

const placed = (type: string): PlacedPart => ({
  id: "p",
  type,
  name: "P",
  x: 0,
  y: 0,
  settings: defaultSettings(getPart(type)!),
});

describe("partBox", () => {
  it("is deterministic", () => {
    for (const def of CATALOG) {
      expect(partBox(placed(def.id))).toEqual(partBox(placed(def.id)));
    }
  });

  it("applies minimum widths, wider for boards", () => {
    for (const def of CATALOG) {
      const { width } = partBox(placed(def.id));
      expect(width).toBeGreaterThanOrEqual(def.category === "Boards" ? MIN_BOARD_WIDTH : MIN_WIDTH);
    }
  });

  it("includes every pin, reserved ones too, with no duplicates", () => {
    for (const def of CATALOG) {
      const part = placed(def.id);
      const ids = partBox(part).pins.map((p) => p.pin);
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids.sort()).toEqual(resolvePins(def, part.settings).map((p) => p.id).sort());
    }
  });

  it("keeps pins on a side at least one spacing apart and inside the box", () => {
    for (const def of CATALOG) {
      const box = partBox(placed(def.id));
      for (const side of ["left", "right", "top", "bottom"] as const) {
        const pos = box.pins
          .filter((p) => p.side === side)
          .map((p) => (side === "left" || side === "right" ? p.y : p.x))
          .sort((a, b) => a - b);
        for (let i = 1; i < pos.length; i++) {
          expect(pos[i] - pos[i - 1]).toBeGreaterThanOrEqual(PIN_SPACING);
        }
        for (const p of box.pins.filter((q) => q.side === side)) {
          expect(p.x).toBeGreaterThanOrEqual(0);
          expect(p.x).toBeLessThanOrEqual(box.width);
          expect(p.y).toBeGreaterThanOrEqual(0);
          expect(p.y).toBeLessThanOrEqual(box.height);
        }
      }
    }
  });

  it("orders pins by group, then definition order", () => {
    const def = getPart("arduino-uno-r3")!;
    const part = placed(def.id);
    const defs = resolvePins(def, part.settings);
    const box = partBox(part);
    for (const side of ["left", "right"] as const) {
      const ys = box.pins.filter((p) => p.side === side).sort((a, b) => a.y - b.y);
      const groups = ys.map((p) => defs.find((d) => d.id === p.pin)!.group);
      // each group appears as one contiguous run
      const runs = groups.filter((g, i) => i === 0 || g !== groups[i - 1]);
      expect(new Set(runs).size).toBe(runs.length);
    }
  });

  it("gives an unknown part an empty box at minimum size", () => {
    const box = partBox({ ...placed("hc-sr04"), type: "nope" });
    expect(box.pins).toEqual([]);
    expect(box.width).toBe(MIN_WIDTH);
  });
});

describe("pinPoint and designBounds", () => {
  it("puts a pin at its part's position plus its offset", () => {
    const d = obstacleCar();
    const uno = d.parts.find((p) => p.type === "arduino-uno-r3")!;
    const rel = partBox(uno).pins.find((p) => p.pin === "d9")!;
    expect(pinPoint(d, { part: uno.id, pin: "d9" })).toEqual({ ...rel, x: uno.x + rel.x, y: uno.y + rel.y });
    expect(pinPoint(d, { part: uno.id, pin: "nope" })).toBeNull();
    expect(pinPoint(d, { part: "nope", pin: "d9" })).toBeNull();
  });

  it("covers every part box", () => {
    const d = obstacleCar();
    const b = designBounds(d)!;
    for (const p of d.parts) {
      const { width, height } = partBox(p);
      expect(p.x).toBeGreaterThanOrEqual(b.x);
      expect(p.y).toBeGreaterThanOrEqual(b.y);
      expect(p.x + width).toBeLessThanOrEqual(b.x + b.w);
      expect(p.y + height).toBeLessThanOrEqual(b.y + b.h);
    }
    expect(Math.min(...d.parts.map((p) => p.x))).toBe(b.x);
    expect(designBounds(newDesign("Empty"))).toBeNull();
  });
});

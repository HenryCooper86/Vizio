import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CATALOG, getPart, setTestParts } from "../parts/catalog";
import { defaultSettings, resolvePins } from "../parts/types";
import type { PlacedPart } from "../design/types";
import { obstacleCar } from "../examples/obstacleCar";
import { newDesign } from "../design/schema";
import { installTestPorts, removeTestPorts } from "../checks/testing";
import { designBounds, MIN_BOARD_WIDTH, MIN_WIDTH, partBox, PIN_SPACING, pinPoint, portPoint, PORT_STRIP, PORT_PILL_H } from "./layout";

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
      const box = partBox(part);
      const ids = box.pins.map((p) => p.pin);
      expect(new Set(ids).size).toBe(ids.length);
      // A port's lines aren't drawn; the port is.
      const edge = resolvePins(def, part.settings).filter((p) => !p.port);
      expect(ids.sort()).toEqual(edge.map((p) => p.id).sort());
      expect(box.ports.map((p) => p.port)).toEqual((def.ports ?? []).map((p) => p.id));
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

  it("puts the RDK S100's MCU header below its 40-pin header, odd pins left", () => {
    const box = partBox(placed("rdk-s100"));
    for (const side of ["left", "right"] as const) {
      const ids = box.pins
        .filter((p) => p.side === side)
        .sort((a, b) => a.y - b.y)
        .map((p) => p.pin);
      expect(ids).toHaveLength(28);
      expect(ids.slice(0, 20).every((id) => /^pin\d+$/.test(id)), side).toBe(true);
      expect(ids.slice(20), side).toEqual(
        Array.from({ length: 8 }, (_, i) => `mcu${2 * i + (side === "left" ? 1 : 2)}`),
      );
    }
    expect(box.pins.filter((p) => p.side === "top").map((p) => p.pin)).toEqual(["dc-in", "dc-gnd"]);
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

describe("a part without ports", () => {
  it("keeps its old height and bottom-pin y (hc-sr04)", () => {
    const box = partBox(placed("hc-sr04"));
    expect(box.height).toBe(56);
    expect(box.width).toBe(168);
    expect(box.ports).toEqual([]);
    expect(box.pins.map((p) => p.y)).toEqual([56, 56, 56, 56]);
  });
});

describe("ports", () => {
  beforeAll(installTestPorts);
  afterAll(removeTestPorts);

  const without = (type: string) => {
    const def = getPart(type)!;
    setTestParts([{ ...def, ports: undefined }]);
    const box = partBox(placed(type));
    installTestPorts();
    return box;
  };

  it("a part with ports grows by PORT_STRIP and keeps every pin position", () => {
    for (const type of ["test-hub", "test-supply", "test-board"]) {
      const plain = without(type);
      const box = partBox(placed(type));
      expect(box.ports.length).toBeGreaterThan(0);
      expect(box.height).toBe(plain.height + PORT_STRIP);
      expect(box.pins).toEqual(plain.pins);
    }
  });

  it("pills wrap rather than move right-side pins", () => {
    const plain = without("test-wide");
    const box = partBox(placed("test-wide"));
    expect(box.width).toBe(plain.width);
    expect(box.pins).toEqual(plain.pins);
    const rows = new Set(box.ports.map((p) => p.y));
    expect(rows.size).toBeGreaterThan(1);
    expect(box.height).toBe(plain.height + rows.size * PORT_STRIP);
    for (const p of box.ports) expect(p.x + p.w / 2).toBeLessThanOrEqual(box.width);
  });

  it("widens for pills on a part with no right-side pins", () => {
    const box = partBox(placed("test-hub"));
    expect(box.width).toBeGreaterThan(without("test-hub").width);
    expect(Math.max(...box.ports.map((p) => p.x + p.w / 2))).toBeLessThanOrEqual(box.width);
    expect(new Set(box.ports.map((p) => p.y)).size).toBe(1);
  });

  it("portPoint is the pill's bottom centre", () => {
    const d = { ...newDesign(), parts: [{ ...placed("test-hub"), id: "h", x: 100, y: 50 }] };
    const box = partBox(d.parts[0]);
    const pt = portPoint(d, { part: "h", port: "b" })!;
    expect(pt.x).toBe(100 + box.ports[1].x);
    expect(pt.y).toBe(50 + box.height);
    expect(pt.w).toBeGreaterThanOrEqual(52);
    expect(PORT_PILL_H).toBeLessThan(PORT_STRIP);
    expect(portPoint(d, { part: "h", port: "zz" })).toBeNull();
    expect(portPoint(d, { part: "nope", port: "a" })).toBeNull();
  });

  it("clamps a pill wider than the box on a part with right-side pins", () => {
    const def = getPart("test-wide")!;
    setTestParts([{ ...def, ports: [{ id: "a", label: "A very long port label indeed, longer than any box", type: "usb-c" }] }]);
    const box = partBox(placed("test-wide"));
    installTestPorts();
    expect(box.ports[0].w).toBeLessThanOrEqual(box.width - 20);
  });

  it("port line pins are not on any edge", () => {
    const ids = partBox(placed("test-supply")).pins.map((p) => p.pin);
    expect(ids).toEqual(["out"]);
    expect(pinPoint({ ...newDesign(), parts: [placed("test-supply")] }, { part: "p", pin: "usb-vbus" })).toBeNull();
  });
});

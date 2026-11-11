// The 10 kΩ potentiometer as a voltage divider.

import { describe, expect, it } from "vitest";
import { getPart } from "../../parts/catalog";
import type { DeviceContext } from "../types";
import { potentiometer } from "./potentiometer";

const make = (type: string, volts: number | null = 5): DeviceContext => ({
  partId: "x",
  part: { id: "x", type, name: "", x: 0, y: 0, settings: {} },
  def: getPart(type)!,
  random: () => 0,
  fixedLevel: () => null,
  neighbour: () => null,
  netVolts: () => volts,
});

describe("10 kΩ potentiometer", () => {
  it("the wiper runs from 0 V to the supply over 0 to 100 % of travel", () => {
    const d = potentiometer(make("potentiometer-10k", 5));
    expect(d.scene).toEqual([{ id: "turn", kind: "range", min: 0, max: 100, step: 1, value: 50, unit: "%" }]);
    for (const [turn, v] of [[0, 0], [25, 1.25], [50, 2.5], [100, 5]] as const) {
      d.setScene("turn", turn);
      expect(d.readAnalog!("wiper", 0)).toBe(v);
    }
    d.setScene("turn", 140);
    expect(d.readAnalog!("wiper", 0)).toBe(5);
    d.setScene("turn", -3);
    expect(d.readAnalog!("wiper", 0)).toBe(0);
    expect(d.visual(0)).toEqual({ kind: "knob", turn: 0 });
  });

  it("follows a 3.3 V supply, and holds no level on the pins", () => {
    const d = potentiometer(make("potentiometer-10k", 3.3));
    d.setScene("turn", 100);
    expect(d.readAnalog!("wiper", 0)).toBe(3.3);
    expect(d.readAnalog!("vcc", 0)).toBeNull();
    expect(d.read("wiper", 0)).toBeNull();
    expect(potentiometer(make("potentiometer-10k", null)).readAnalog!("wiper", 0)).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { getPart } from "../../parts/catalog";
import type { DeviceContext } from "../types";
import { pirHcSr501 } from "./pir";

const ctx: DeviceContext = {
  partId: "p",
  part: { id: "p", type: "pir-hc-sr501", name: "", x: 0, y: 0, settings: {} },
  def: getPart("pir-hc-sr501")!,
  random: () => 0,
  fixedLevel: () => null,
  neighbour: () => null,
};

describe("HC-SR501 PIR motion sensor", () => {
  it("OUT is low until the motion knob is switched on, then high, and back", () => {
    const d = pirHcSr501(ctx);
    expect(d.read("out", 0)).toBe(0);
    expect(d.scene).toEqual([{ id: "motion", kind: "toggle", value: false }]);
    d.setScene("motion", true);
    expect(d.read("out", 1)).toBe(1);
    expect(d.visual(1)).toEqual({ kind: "motion", detected: true });
    d.setScene("motion", false);
    expect(d.read("out", 2)).toBe(0);
    expect(d.visual(2)).toEqual({ kind: "motion", detected: false });
  });

  it("holds nothing on its other pins and ignores a wrong knob value", () => {
    const d = pirHcSr501(ctx);
    expect(d.read("vcc", 0)).toBeNull();
    expect(d.read("gnd", 0)).toBeNull();
    d.setScene("motion", "yes");
    expect(d.read("out", 0)).toBe(0);
  });
});

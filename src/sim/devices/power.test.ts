import { describe, expect, it } from "vitest";
import { builder } from "../../checks/testing";
import { getPart } from "../../parts/catalog";
import { loadOn } from "../../tables/powerBudget";
import { noiseFor } from "../noise";
import type { DeviceContext } from "../types";
import { curve, power, POWER_TYPES } from "./power";
import { DEVICE_FACTORIES } from "./index";

const ctx = (
  type: string,
  settings: Record<string, boolean | number | string> = {},
  extra: Partial<DeviceContext> = {},
): DeviceContext => ({
  partId: "p",
  part: { id: "p", type, name: "", x: 0, y: 0, settings },
  def: getPart(type)!,
  random: noiseFor("d", "p"),
  fixedLevel: () => null,
  neighbour: () => null,
  ...extra,
});

const at = (type: string, charge: number, settings = {}) => {
  const d = power(ctx(type, settings));
  d.setScene("charge", charge);
  return d.visual(0) as { volts: number; charge: number };
};

describe("the power parts", () => {
  it("one factory serves every power part type", () => {
    // The HUSB238 is listed as a rail but has its own model: it also answers on I²C (R205).
    for (const t of POWER_TYPES) expect(DEVICE_FACTORIES[t], t).toBe(t === "husb238-pd" ? DEVICE_FACTORIES[t] : power);
    expect(POWER_TYPES).toHaveLength(16);
  });

  it("2S LiPo: 8.4 V full, 7.4 V at half, 6.6 V empty", () => {
    expect(at("lipo-2s", 100)).toMatchObject({ volts: 8.4, charge: 100 });
    expect(at("lipo-2s", 50).volts).toBe(7.4);
    expect(at("lipo-2s", 0)).toMatchObject({ volts: 6.6, charge: 0 });
    expect(at("lipo-2s", 75).volts).toBe(7.9);
  });

  it("1S LiPo: 4.2 V full, 3.7 V at half, 3.0 V empty", () => {
    expect(at("lipo-1s", 100)).toMatchObject({ volts: 4.2, charge: 100 });
    expect(at("lipo-1s", 50).volts).toBe(3.7);
    expect(at("lipo-1s", 0)).toMatchObject({ volts: 3, charge: 0 });
  });

  it("the TP4056 module's output follows the cell on B+, else its catalog figure; the MT3608's follows its setting", () => {
    const alone = power(ctx("tp4056-module"));
    expect(alone.scene).toEqual([]);
    expect(alone.visual(0)).toMatchObject({ volts: 3.7, charge: null });
    const cell = power(ctx("tp4056-module", {}, { netVolts: (pin) => (pin === "b_plus" ? 3.9 : null) }));
    expect(cell.visual(0)).toMatchObject({ volts: 3.9 });
    expect(power(ctx("mt3608")).visual(0)).toMatchObject({ volts: 5 });
    expect(power(ctx("mt3608", { outVolts: 12 })).visual(0)).toMatchObject({ volts: 12 });
  });

  it("AA packs: the catalog volts full and at half, 1.0 V a cell empty", () => {
    expect(at("aa-pack-4", 100).volts).toBe(6);
    expect(at("aa-pack-4", 50).volts).toBe(6);
    expect(at("aa-pack-4", 0).volts).toBe(4);
    expect(at("aa-pack-6", 100).volts).toBe(9);
    expect(at("aa-pack-6", 0).volts).toBe(6);
    // NiMH cells are 1.2 V nominal: full reads that figure too.
    expect(at("aa-pack-4", 100, { cells: "nimh" }).volts).toBe(4.8);
    expect(at("aa-pack-4", 50, { cells: "nimh" }).volts).toBe(4.8);
    expect(at("aa-pack-4", 0, { cells: "nimh" }).volts).toBe(4);
  });

  it("the charge knob is a 0–100 % range, clamped, on batteries only", () => {
    const d = power(ctx("lipo-2s"));
    expect(d.scene).toEqual([{ id: "charge", kind: "range", min: 0, max: 100, step: 1, value: 100, unit: "%" }]);
    d.setScene("charge", 150);
    expect(d.scene[0]).toMatchObject({ value: 100 });
    d.setScene("charge", -5);
    expect(d.scene[0]).toMatchObject({ value: 0 });
    d.setScene("charge", Number.NaN);
    expect(d.scene[0]).toMatchObject({ value: 0 });
    for (const t of [
      "lm2596",
      "dc-power-supply-12v",
      "rdk-x5-power-adapter",
      "rdk-x5-poe-module",
      "rdk-x3-camera-adapter",
    ]) {
      const s = power(ctx(t));
      expect(s.scene, t).toEqual([]);
      s.setScene("charge", 10);
      expect(s.visual(0), t).toMatchObject({ charge: null });
    }
  });

  it("curve passes through its three points", () => {
    expect(curve(0, 1, 2, 4)).toBe(1);
    expect(curve(50, 1, 2, 4)).toBe(2);
    expect(curve(100, 1, 2, 4)).toBe(4);
    expect(curve(-10, 1, 2, 4)).toBe(1);
    expect(curve(999, 1, 2, 4)).toBe(4);
  });

  it("the LM2596 gives its outVolts setting", () => {
    expect(power(ctx("lm2596")).visual(0)).toMatchObject({ kind: "power", volts: 5, charge: null });
    expect(power(ctx("lm2596", { outVolts: 3.3 })).visual(0)).toMatchObject({ volts: 3.3 });
    expect(power(ctx("lm2596", { outVolts: 12 })).visual(0)).toMatchObject({ volts: 12 });
    // analogRead on a pin wired to OUT+ reads it; the input and ground pins are not outputs.
    const d = power(ctx("lm2596", { outVolts: 3.3 }));
    expect(d.readAnalog!("out_plus", 0)).toBe(3.3);
    expect(d.readAnalog!("in_plus", 0)).toBeNull();
  });

  it("fixed supplies give their def's volts", () => {
    expect(power(ctx("dc-power-supply-12v")).visual(0)).toMatchObject({ volts: 12 });
    expect(power(ctx("rdk-x5-power-adapter")).visual(0)).toMatchObject({ volts: 5 });
    expect(power(ctx("rdk-x5-poe-module")).visual(0)).toMatchObject({ volts: 5 });
  });

  it("a part that only passes power on reports the supply on its power-in net", () => {
    const d = power(ctx("rdk-x3-camera-adapter", {}, { netVolts: (pin) => (pin === "csi24-3v3" ? 3.3 : null) }));
    expect(d.visual(0)).toMatchObject({ volts: 3.3 });
    expect(power(ctx("rdk-x3-camera-adapter")).visual(0)).toMatchObject({ volts: 0 });
  });

  it("shows the budget's load in amps", () => {
    const loaded = power(ctx("dc-power-supply-12v", {}, { loadMa: () => 1234 }));
    expect(loaded.visual(0)).toMatchObject({ amps: 1.23 });
    expect(power(ctx("dc-power-supply-12v", {}, { loadMa: () => null })).visual(0)).toMatchObject({ amps: 0 });
    expect(power(ctx("dc-power-supply-12v")).visual(0)).toMatchObject({ amps: 0 });
  });
});

describe("loadOn, the budget's load on a part", () => {
  const sonarMa = getPart("hc-sr04")!.pins as { id: string; typicalMa?: { value: number } }[];
  const typical = sonarMa.find((p) => p.id === "vcc")!.typicalMa!.value;

  it("a supply's load is its block's typical current", () => {
    const b = builder();
    const bat = b.add("aa-pack-4");
    const hc = b.add("hc-sr04");
    b.wire([bat, "plus"], [hc, "vcc"]);
    b.wire([bat, "minus"], [hc, "gnd"]);
    expect(loadOn(b.design, bat)).toBeCloseTo(typical, 6);
  });

  it("a regulator's load is what sits behind it, at its output; the supply's is converted up", () => {
    const b = builder();
    const bat = b.add("lipo-2s");
    const lm = b.add("lm2596");
    const hc = b.add("hc-sr04");
    b.wire([bat, "plus"], [lm, "in_plus"]);
    b.wire([lm, "out_plus"], [hc, "vcc"]);
    expect(loadOn(b.design, lm)).toBeCloseTo(typical, 6);
    const onBattery = loadOn(b.design, bat)!;
    expect(onBattery).toBeLessThan(typical + 20); // 5 V at 73 % from 7.4 V is less than the sensor's own, plus the LM2596's idle
    expect(onBattery).toBeGreaterThan(0);
  });

  it("a part that is neither is null", () => {
    const b = builder();
    const hc = b.add("hc-sr04");
    expect(loadOn(b.design, hc)).toBeNull();
  });
});

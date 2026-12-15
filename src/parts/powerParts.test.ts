// R205: the two Pololu regulators, the MAX17048 fuel gauge and the HUSB238 PD
// breakout: their pins in the makers' order and the figures that matter.
import { describe, expect, it } from "vitest";
import { getPart } from "./catalog";
import { resolvePins, type Figure, type PinDef, type SettingValues } from "./types";

const pins = (id: string, s: SettingValues = {}): PinDef[] => resolvePins(getPart(id)!, { ...Object.fromEntries((getPart(id)!.settings ?? []).map((x) => [x.id, x.default])), ...s });
const pin = (id: string, pinId: string, s: SettingValues = {}) => pins(id, s).find((p) => p.id === pinId)!;
const f = (x: Figure | undefined) => (x ? [x.value, Boolean(x.estimate)] : undefined);

describe("Pololu S9V11F5", () => {
  it("has the three connections of its pinout picture, 5 V out, 3 to 16 V in", () => {
    expect(pins("pololu-s9v11f5").map((p) => [p.id, p.label, p.kind])).toEqual([["vin", "VIN", "power-in"], ["gnd", "GND", "ground"], ["vout", "VOUT", "power-out"]]);
    const vin = pin("pololu-s9v11f5", "vin");
    expect([f(vin.minInVolts), f(vin.maxInVolts), f(vin.drawMa)]).toEqual([[3, false], [16, false], [0.2, false]]);
    const vout = pin("pololu-s9v11f5", "vout");
    expect(f(vout.volts)).toEqual([5, false]);
    expect(vout.drawsFrom).toMatchObject({ pins: ["vin"], converter: "switching", efficiency: { value: 0.8, estimate: true } });
    expect(pin("pololu-s9v11f5", "vout", { input: "mid" }).drawsFrom).toMatchObject({ efficiency: { value: 0.85 } });
    expect(pin("pololu-s9v11f5", "vout", { input: "high" }).drawsFrom).toMatchObject({ efficiency: { value: 0.85 } });
    for (const p of pins("pololu-s9v11f5")) expect(getPart("pololu-s9v11f5")!.sources, p.id).toContain(p.volts?.source ?? getPart("pololu-s9v11f5")!.sources[0]);
  });

  it("budgets the output by the input range: the graph's 3 V point for a cell, the page's 1.5 A from 4.8 V", () => {
    const budget = (input: string) => f(pin("pololu-s9v11f5", "vout", { input }).maxCurrentMa);
    expect(budget("cell")).toEqual([800, true]);
    expect(budget("mid")).toEqual([1500, false]);
    expect(budget("high")).toEqual([1250, true]);
  });
});

describe("Pololu S9V11F3S5", () => {
  it("has VOUT, GND, VIN, EN and PG in the picture's order, with SEL a setting", () => {
    expect(pins("pololu-s9v11f3s5").map((p) => [p.id, p.label, p.kind])).toEqual([
      ["vout", "VOUT", "power-out"], ["gnd", "GND", "ground"], ["vin", "VIN", "power-in"], ["en", "EN", "input"], ["pg", "PG", "output"],
    ]);
    expect(pins("pololu-s9v11f3s5").filter((p) => p.required).map((p) => p.id)).toEqual(["vout", "gnd", "vin"]);
    expect(f(pin("pololu-s9v11f3s5", "vout").volts)).toEqual([3.3, false]);
    expect(f(pin("pololu-s9v11f3s5", "vout", { output: "5" }).volts)).toEqual([5, false]);
  });

  it("EN follows VIN through its 100 kΩ pull-up and wakes above 0.8 V; PG is open drain with no level", () => {
    const en = pin("pololu-s9v11f3s5", "en");
    expect([en.logic, en.pullUp, f(en.minHigh as Figure)]).toEqual([{ followsPin: "vin" }, true, [0.8, false]]);
    const pg = pin("pololu-s9v11f3s5", "pg");
    expect([pg.logic, pg.pullUp, pg.required]).toEqual([undefined, undefined, undefined]);
  });

  it("budgets 1.5 A from 4.8 V and the graph's 3 V point on a cell, by output", () => {
    const budget = (output: string, input: string) => f(pin("pololu-s9v11f3s5", "vout", { output, input }).maxCurrentMa);
    expect(budget("3.3", "cell")).toEqual([1150, true]);
    expect(budget("5", "cell")).toEqual([900, true]);
    expect(budget("3.3", "mid")).toEqual([1500, false]);
    expect(budget("5", "mid")).toEqual([1500, false]);
  });
});

describe("MAX17048 fuel gauge", () => {
  it("is an I²C sensor on a cell: Bat is cell-only and required, VIN only feeds the pull-ups", () => {
    const part = getPart("max17048-fuel-gauge")!;
    expect(part.category).toBe("Sensors");
    expect(pins(part.id).map((p) => p.label)).toEqual(["VIN", "GND", "SCL", "SDA", "INT", "QStart", "Bat"]);
    expect(pins(part.id).filter((p) => p.required).map((p) => p.id)).toEqual(["vin", "gnd", "scl", "sda", "bat"]);
    const bat = pin(part.id, "bat");
    expect([f(bat.minInVolts), f(bat.maxInVolts), f(bat.drawMa), bat.cellOnly]).toEqual([[2.5, false], [4.5, false], [0.04, false], true]);
    for (const id of ["scl", "sda"]) expect([pin(part.id, id).pullUp, pin(part.id, id).logic, pin(part.id, id).needs]).toEqual([true, { followsPin: "vin" }, [id === "scl" ? "i2c-scl" : "i2c-sda"]]);
    expect(pin(part.id, "int").kind).toBe("output");
    expect(pin(part.id, "int").logic).toEqual({ followsPin: "vin" });
  });
});

describe("HUSB238 PD breakout", () => {
  it("is a supply on V+ whose voltage and current are its jumpers", () => {
    const part = getPart("husb238-pd")!;
    expect([part.category, part.alwaysPowered, part.mains]).toEqual(["Power", true, true]);
    expect(pins(part.id).map((p) => [p.id, p.label, p.kind])).toEqual([["vplus", "V+", "power-out"], ["gnd", "GND", "ground"], ["scl", "SCL", "input"], ["sda", "SDA", "input"]]);
    const v = (volts: string, amps: string) => f(pin(part.id, "vplus", { volts, amps }).volts)!.concat(f(pin(part.id, "vplus", { volts, amps }).maxCurrentMa)!);
    expect(v("5", "1")).toEqual([5, false, 1000, false]);
    expect(v("20", "3")).toEqual([20, false, 3000, false]);
    expect(part.settings!.map((s) => s.id)).toEqual(["volts", "amps"]);
    // no pull-ups on the board
    for (const id of ["scl", "sda"]) expect(pin(part.id, id).pullUp).toBeUndefined();
  });
});

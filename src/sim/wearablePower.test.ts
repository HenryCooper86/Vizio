// R205: the MAX17048 fuel gauge, the HUSB238 PD breakout and the Pololu
// regulators as simulated parts, read the way a host reads them.
import { describe, expect, it } from "vitest";
import { runChecks } from "../checks";
import { builder } from "../checks/testing";
import { getPart } from "../parts/catalog";
import { resolvePins } from "../parts/types";
import { simModel } from "./model";
import { gaugeReading } from "./devices/max17048Math";
import { contractOf } from "./devices/husb238Math";
import type { SimBoard } from "./types";

const open = (d: ReturnType<typeof builder>["design"], id: string) => simModel(d, runChecks(d), id);
const dev = (b: SimBoard, id: string) => b.devices.find((x) => x.part.id === id)!.device!;

function gaugeOnUno() {
  const b = builder();
  const board = b.add("arduino-uno-r3");
  const cell = b.add("lipo-1s");
  const gauge = b.add("max17048-fuel-gauge");
  b.wire([gauge, "vin"], [board, "5v"]);
  b.wire([gauge, "gnd"], [board, "gnd1"]);
  b.wire([gauge, "sda"], [board, "a4"]);
  b.wire([gauge, "scl"], [board, "a5"]);
  b.wire([gauge, "bat"], [cell, "plus"]);
  b.wire([cell, "minus"], [board, "gnd1"]);
  return { d: b.design, board, cell, gauge };
}

describe("MAX17048 fuel gauge", () => {
  it("answers at 0x36 with the cell's volts and charge", () => {
    const { d, board, cell, gauge } = gaugeOnUno();
    const sim = open(d, board);
    const g = dev(sim, gauge);
    expect(g.i2c?.address).toBe(0x36);
    // Full cell: 4.2 V, 100 %.
    let r = gaugeReading(g.i2c!.read(4, 0x02, 0));
    expect(r.volts).toBeCloseTo(4.2, 2);
    expect(r.percent).toBeCloseTo(100, 0);
    // The cell's own charge knob moves both.
    dev(sim, cell).setScene("charge", 50);
    r = gaugeReading(g.i2c!.read(4, 0x02, 1));
    expect(r.volts).toBeCloseTo(3.7, 2);
    expect(r.percent).toBeCloseTo(50, 0);
  });

  it("reports VERSION 0x001_, the CONFIG default, and takes a reset", () => {
    const { d, board, gauge } = gaugeOnUno();
    const g = dev(open(d, board), gauge);
    const v = g.i2c!.read(2, 0x08, 0);
    expect((((v[0] << 8) | v[1]) & 0xfff0)).toBe(0x0010);
    expect(g.i2c!.read(2, 0x0c, 0)).toEqual([0x97, 0x1c]);
    g.i2c!.write([0x1a, 0x00, 0x00], 0); // clear the reset indicator
    expect(g.i2c!.read(2, 0x1a, 0)).toEqual([0, 0]);
    g.i2c!.write([0xfe, 0x54, 0x00], 0); // power-on reset
    expect(g.i2c!.read(2, 0x1a, 0)).toEqual([0x01, 0x00]);
  });
});

describe("HUSB238 PD breakout", () => {
  function pdOnUno(settings: Record<string, string>) {
    const b = builder();
    const board = b.add("arduino-uno-r3");
    const pd = b.add("husb238-pd", settings);
    b.wire([pd, "scl"], [board, "a5"]);
    b.wire([pd, "sda"], [board, "a4"]);
    b.wire([pd, "gnd"], [board, "gnd1"]);
    b.wire([pd, "vplus"], [board, "vin"]);
    return { d: b.design, board, pd };
  }

  it("starts with the contract its jumpers say and lets a host ask for another", () => {
    const { d, board, pd } = pdOnUno({ volts: "9", amps: "2" });
    const p = dev(open(d, board), pd);
    expect(p.i2c?.address).toBe(0x08);
    expect(contractOf(p.i2c!.read(1, 0x00, 0)[0])).toEqual({ volts: 9, amps: 2 });
    expect(p.visual(0)).toMatchObject({ kind: "power", volts: 9 });
    p.i2c!.write([0x08, 0xa0], 0); // choose 20 V
    p.i2c!.write([0x09, 0x01], 0); // request it
    expect(contractOf(p.i2c!.read(1, 0x00, 1)[0])).toEqual({ volts: 20, amps: 2 });
    expect(p.visual(0)).toMatchObject({ volts: 20 });
    p.i2c!.write([0x09, 0x10], 0); // reset: back to the jumper voltage (9 V here)
    expect(contractOf(p.i2c!.read(1, 0x00, 2)[0])?.volts).toBe(9);
  });
});

describe("the regulators and the PD breakout in the checks", () => {
  const names = (d: ReturnType<typeof builder>["design"]) => runChecks(d).map((w) => w.id);

  it("a 2S LiPo through the S9V11F5 into an Uno's 5 V pin raises nothing; 20 V from a PD breakout on its VIN does", () => {
    const b = builder();
    const board = b.add("arduino-uno-r3");
    const cell = b.add("lipo-2s");
    const reg = b.add("pololu-s9v11f5");
    b.wire([cell, "plus"], [reg, "vin"]);
    b.wire([cell, "minus"], [reg, "gnd"]);
    b.wire([reg, "gnd"], [board, "gnd1"]);
    b.wire([reg, "vout"], [board, "5v"]);
    expect(runChecks(b.design).filter((w) => w.severity === "problem")).toEqual([]);

    const c = builder();
    const board2 = c.add("arduino-uno-r3");
    const pd = c.add("husb238-pd", { volts: "20", amps: "1" });
    c.wire([pd, "vplus"], [board2, "vin"]);
    c.wire([pd, "gnd"], [board2, "gnd1"]);
    expect(names(c.design).length).toBeGreaterThan(0);
  });

  it("the S9V11F5 on a single cell can't carry what a 2 A load wants", () => {
    const b = builder();
    const board = b.add("arduino-uno-r3");
    const cell = b.add("lipo-1s");
    const reg = b.add("pololu-s9v11f5");
    const servo = b.add("mg996r");
    b.wire([cell, "plus"], [reg, "vin"]);
    b.wire([cell, "minus"], [reg, "gnd"]);
    b.wire([reg, "gnd"], [board, "gnd1"]);
    b.wire([reg, "vout"], [servo, "vplus"]);
    b.wire([servo, "gnd"], [reg, "gnd"]);
    expect(names(b.design).some((id) => id.startsWith("too-much-current:"))).toBe(true);
  });

  it("a 5 V Uno pin driving the S9V11F3S5's EN while VIN is a 1S LiPo raises no over-voltage warning; EN's limit is VIN's own 16 V", () => {
    const b = builder();
    const board = b.add("arduino-uno-r3");
    const cell = b.add("lipo-1s");
    const reg = b.add("pololu-s9v11f3s5");
    b.wire([cell, "plus"], [reg, "vin"]);
    b.wire([cell, "minus"], [reg, "gnd"]);
    b.wire([reg, "gnd"], [board, "gnd1"]);
    b.wire([board, "d2"], [reg, "en"]);
    const ids = names(b.design);
    expect(ids.filter((id) => /voltage|over/i.test(id)), ids.join(", ")).toEqual([]);
    // Rule 2 reads maxSignalVolts for a tolerant5V input: without the figure the limit would be unknown, with it 16 V.
    const en = resolvePins(getPart("pololu-s9v11f3s5")!, {}).find((p) => p.id === "en")!;
    expect([en.tolerant5V, en.maxSignalVolts?.value]).toEqual([true, 16]);
  });
});

// R200: the 1S LiPo cell, the TP4056 charger module and the MT3608 boost
// converter in the checks and the power budget: what each can feed, what
// feeds it, and the warnings a wrong wiring gets.

import { describe, expect, it } from "vitest";
import { getPart } from "../parts/catalog";
import { builder } from "./testing";
import { runChecks } from "./index";
import { powerBudget } from "../tables/powerBudget";

const ids = (d: ReturnType<typeof builder>["design"]) => runChecks(d).map((w) => w.rule);

/**
 * A BNO085 head tracker on an Uno's I²C pins, its VIN from `supply` (a pin on a
 * power part) and its ground from `ground`. The Uno's own ground joins it, so
 * no ground warning is about the test.
 */
function tracker(b: ReturnType<typeof builder>, supply: [string, string], ground: [string, string]) {
  const uno = b.add("arduino-uno-r3");
  const imu = b.add("bno085");
  b.wire([imu, "vin"], supply);
  b.wire([imu, "gnd"], ground);
  b.wire([imu, "sda"], [uno, "a4"]);
  b.wire([imu, "scl"], [uno, "a5"]);
  b.wire([uno, "gnd1"], ground);
  return { uno, imu };
}

describe("1S LiPo cell", () => {
  it("is a 3.7 V battery with a capacity setting, a 4.2 V full level and a sourced 2 A lead", () => {
    const def = getPart("lipo-1s")!;
    const plus = def.pins instanceof Function ? null : def.pins.find((p) => p.id === "plus")!;
    expect(def.category).toBe("Power");
    expect(def.alwaysPowered).toBe(true);
    expect(plus!.volts!.value).toBe(3.7);
    expect(plus!.maxVolts!.value).toBe(4.2);
    expect(plus!.maxCurrentMa!.estimate).toBeUndefined();
    expect(def.settings!.find((s) => s.id === "capacityMah")!.default).toBe(1200);
  });

  it("runs a BNO085 (3 V to 5 V) from its + with no warning", () => {
    const b = builder();
    const cell = b.add("lipo-1s");
    tracker(b, [cell, "plus"], [cell, "minus"]);
    expect(ids(b.design)).toEqual([]);
  });

  it("on the Uno's 5V pin it is a second source tied to the board's rail", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const cell = b.add("lipo-1s");
    b.wire([cell, "plus"], [uno, "5v"]);
    b.wire([cell, "minus"], [uno, "gnd1"]);
    expect(ids(b.design)).toContain("power-wrong-place");
  });
});

describe("TP4056 charger module", () => {
  it("joins its input's ground to the protected OUT−, never to the cell's B−, which the protection switches (R202)", () => {
    const tp = getPart("tp4056-module")!;
    expect(tp.ties).toEqual([["in_minus", "out_minus"]]);
    expect(tp.ties!.flat()).not.toContain("b_minus");
  });

  it("works on its cell alone: IN+ and IN− are only for charging and are not required (R202)", () => {
    const b = builder();
    const cell = b.add("lipo-1s");
    const tp = b.add("tp4056-module");
    b.wire([cell, "plus"], [tp, "b_plus"]);
    b.wire([cell, "minus"], [tp, "b_minus"]);
    tracker(b, [tp, "out_plus"], [tp, "out_minus"]);
    expect(ids(b.design)).toEqual([]);
  });

  function charger(input: "ok" | "over") {
    const b = builder();
    const cell = b.add("lipo-1s");
    const tp = b.add("tp4056-module");
    const source = b.add(input === "ok" ? "aa-pack-4" : "lipo-2s");
    b.wire([cell, "plus"], [tp, "b_plus"]);
    b.wire([cell, "minus"], [tp, "b_minus"]);
    b.wire([source, "plus"], [tp, "in_plus"]);
    b.wire([source, "minus"], [tp, "in_minus"]);
    tracker(b, [tp, "out_plus"], [tp, "out_minus"]);
    return { b, tp };
  }

  it("a cell charged from a 6 V pack and a BNO085 fed from OUT+ raise only the charger's 1 A against the pack", () => {
    const { b } = charger("ok");
    // The pack's own 1 A limit is the only thing said: 4 AA cells give 1 A, the charger takes up to 1.05 A.
    expect(ids(b.design)).toEqual(["too-much-current"]);
  });

  it("a 2S pack (8.4 V) on IN+ is over the chip's 8 V maximum", () => {
    const { b } = charger("over");
    const found = runChecks(b.design).filter((w) => w.rule === "power-wrong-place");
    expect(found.length).toBeGreaterThan(0);
    expect(found[0].what).toContain("TP4056");
  });

  it("a 2S pack on B+ is over the 4.2 V the charger holds the cell to", () => {
    const b = builder();
    const tp = b.add("tp4056-module");
    const pack = b.add("lipo-2s");
    const src = b.add("aa-pack-4");
    b.wire([pack, "plus"], [tp, "b_plus"]);
    b.wire([pack, "minus"], [tp, "b_minus"]);
    b.wire([src, "plus"], [tp, "in_plus"]);
    b.wire([src, "minus"], [tp, "in_minus"]);
    expect(runChecks(b.design).some((w) => w.rule === "power-wrong-place" && w.what.includes("B+"))).toBe(true);
  });

  it("the power budget: the 6 V pack carries the charger's estimated 1 A, and the cell carries the tracker through OUT+", () => {
    const { b, tp } = charger("ok");
    const blocks = powerBudget(b.design);
    const onPack = blocks.find((x) => x.title.includes("AA"))!;
    expect(onPack.loads.some((l) => l.part === tp)).toBe(true);
    expect(onPack.typicalMa).toBeCloseTo(1000, 0);
    expect(onPack.estimate).toBe(true);
    const onCell = blocks.find((x) => x.title.includes("1S"))!;
    expect(onCell.typicalMa).toBeCloseTo(11, 0); // the BNO085's estimated 11 mA
    expect(onCell.capacityMah).toBe(1200);
  });
});

describe("MT3608 boost converter", () => {
  function boost(outVolts: number, leds: number, source = "lipo-1s") {
    const b = builder();
    const cell = b.add(source);
    const bc = b.add("mt3608", { outVolts });
    const strip = b.add("ws2812b-strip", { leds });
    const uno = b.add("arduino-uno-r3");
    b.wire([cell, "plus"], [bc, "in_plus"]);
    b.wire([cell, "minus"], [bc, "in_minus"]);
    b.wire([bc, "out_plus"], [strip, "5v"]);
    b.wire([bc, "out_minus"], [strip, "gnd"]);
    b.wire([uno, "d6"], [strip, "din"]);
    b.wire([uno, "gnd1"], [bc, "out_minus"]);
    return { b, bc, strip };
  }

  it("its output follows the setting and its input maximum stays under the output", () => {
    const def = getPart("mt3608")!;
    const pins = (v: number) => (def.pins as (s: Record<string, unknown>) => import("../parts/types").PinDef[])({ outVolts: v });
    expect(pins(5).find((p) => p.id === "out_plus")!.volts!.value).toBe(5);
    expect(pins(12).find((p) => p.id === "out_plus")!.volts!.value).toBe(12);
    expect(pins(5).find((p) => p.id === "in_plus")!.maxInVolts!.value).toBe(4.5);
    expect(pins(28).find((p) => p.id === "in_plus")!.maxInVolts!.value).toBe(24);
    expect(pins(5).find((p) => p.id === "in_plus")!.minInVolts!.value).toBe(2);
    expect(pins(5).find((p) => p.id === "out_plus")!.drawsFrom!.converter).toBe("switching");
  });

  it("a 1S cell into 5 V for a small strip raises nothing", () => {
    const { b } = boost(5, 8);
    expect(ids(b.design)).toEqual([]);
  });

  it("a long strip asks more of the converter than it can give (rule 4)", () => {
    const { b } = boost(5, 60);
    expect(ids(b.design)).toContain("too-much-current");
  });

  it("a 6 V input to a 5 V output is over what a boost converter can take", () => {
    const { b } = boost(5, 8, "aa-pack-4");
    expect(runChecks(b.design).some((w) => w.rule === "power-wrong-place" || w.rule === "voltage-mismatch")).toBe(true);
  });
});

describe("BNO085 reset (R202)", () => {
  it("takes a 5 V board's pin on RST, which the board's 74AHC4050 shifts, with no warning", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const imu = b.add("bno085");
    b.wire([uno, "5v"], [imu, "vin"]);
    b.wire([uno, "gnd1"], [imu, "gnd"]);
    b.wire([uno, "a4"], [imu, "sda"]);
    b.wire([uno, "a5"], [imu, "scl"]);
    b.wire([uno, "d4"], [imu, "rst"]);
    expect(ids(b.design)).toEqual([]);
  });
});

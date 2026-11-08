// Rule 2's "too low" branch: a driver whose high is below the lowest level an
// input reads as high (its datasheet minimum high, `minHigh`). The
// over-voltage branch is tested in signal.test.ts.

import { afterEach, describe, expect, it } from "vitest";
import type { Design } from "../design/types";
import { setTestParts } from "../parts/catalog";
import type { PartDef, PinDef } from "../parts/types";
import { runChecks } from "./index";
import { pinKey } from "./nets";
import { warningId } from "./rules/shared";
import { builder } from "./testing";

const problems = (d: Design) =>
  runChecks(d)
    .filter((w) => w.severity === "problem")
    .map((w) => w.rule);
const ofRule = (d: Design) =>
  runChecks(d).filter((w) => w.rule === "voltage-mismatch");

/** An ESP32 driving an A4988's STEP from IO18, with VDD on `vdd` (or unwired). */
function espA4988(vdd: "5v" | "3v3" | null) {
  const b = builder();
  const esp = b.add("esp32-devkitc");
  const drv = b.add("a4988");
  if (vdd) b.wire([drv, "vdd"], [esp, vdd]);
  b.wire([drv, "gnd2"], [esp, "gnd1"]);
  const w = b.wire([esp, "gpio18"], [drv, "step"]);
  return { b, esp, drv, w };
}

describe("voltage-mismatch: a high too low for the input", () => {
  it("fires for an ESP32 into an A4988 with VDD on 5V, and names the 3V3 pin", () => {
    const { b, esp, drv, w } = espA4988("5v");
    expect(problems(b.design)).toEqual(["voltage-mismatch"]);
    const [v] = ofRule(b.design);
    expect(v.what).toBe(
      "ESP32 DevKitC's IO18 sends a 3.3 V high into A4988 stepper driver's STEP, which needs at least 3.5 V to read it as high.",
    );
    expect(v.what).toContain("3.5 V");
    expect(v.fix).toBe(
      "Wire A4988 stepper driver's VDD to ESP32 DevKitC's 3V3 instead (it takes 3–5.5 V).",
    );
    expect(v.parts).toEqual([esp, drv]);
    expect(v.wires).toEqual([w]);
    expect(v.estimate).toBe(false);
  });

  it("fires for an ESP32 into a TB6612 with VCC on 5V", () => {
    const b = builder();
    const esp = b.add("esp32-devkitc");
    const drv = b.add("tb6612fng");
    b.wire([drv, "vcc"], [esp, "5v"]);
    b.wire([drv, "gnd1"], [esp, "gnd1"]);
    b.wire([esp, "gpio18"], [drv, "ain1"]);
    expect(problems(b.design)).toEqual(["voltage-mismatch"]);
    const [v] = ofRule(b.design);
    expect(v.what).toContain("3.5 V");
    expect(v.fix).toBe(
      "Wire TB6612FNG motor driver's VCC to ESP32 DevKitC's 3V3 instead (it takes 2.7–5.5 V).",
    );
  });

  it("fires for the RDK X3 Module at 1.8 V into L298N IN1, with the level shifter", () => {
    const b = builder();
    const mod = b.add("rdk-x3-module", { io: "1.8" });
    const drv = b.add("l298n");
    b.wire([drv, "gnd"], [mod, "pin6"]);
    b.wire([mod, "pin11"], [drv, "in1"]);
    expect(problems(b.design)).toEqual(["voltage-mismatch"]);
    const [v] = ofRule(b.design);
    expect(v.what).toBe(
      "RDK X3 Module's GPIO17 (pin 11) sends a 1.8 V high into L298N motor driver's IN1, which needs at least 2.3 V to read it as high.",
    );
    expect(v.fix).toBe(
      "Put the Logic level shifter (4-channel) between them: GPIO17 (pin 11) → LV1 and HV1 → IN1, with LV on 1.8 V and HV on 5 V.",
    );
    expect(v.estimate).toBe(false);
  });

  it("gives a board with no fitting power pin the level shifter, even for a VDD-relative input", () => {
    // A TCRT5000's DO at 3.3 V into the A4988: the sensor has no power pin
    // to offer VDD, so the shifter lifts the signal instead.
    const b = builder();
    const esp = b.add("esp32-devkitc");
    const ir = b.add("tcrt5000");
    const drv = b.add("a4988");
    b.wire([ir, "vcc"], [esp, "3v3"]);
    b.wire([ir, "gnd"], [esp, "gnd1"]);
    b.wire([drv, "vdd"], [esp, "5v"]);
    b.wire([drv, "gnd2"], [esp, "gnd2"]);
    b.wire([ir, "do"], [drv, "dir"]);
    const [v] = ofRule(b.design);
    expect(v.fix).toBe(
      "Put the Logic level shifter (4-channel) between them: DO → LV1 and HV1 → DIR, with LV on 3.3 V and HV on 5 V.",
    );
  });

  it("is quiet with VDD on 3V3", () => {
    const { b } = espA4988("3v3");
    expect(ofRule(b.design)).toEqual([]);
    expect(problems(b.design)).toEqual([]);
  });

  it("is quiet for an Uno into an A4988 with VDD on 5V", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const drv = b.add("a4988");
    b.wire([drv, "vdd"], [uno, "5v"]);
    b.wire([drv, "gnd2"], [uno, "gnd1"]);
    b.wire([uno, "d2"], [drv, "step"]);
    expect(ofRule(b.design)).toEqual([]);
  });

  it("is quiet with two drivers on the net (only outputs-fighting, if any)", () => {
    const { b, esp, drv } = espA4988("5v");
    const esp2 = b.add("esp32-devkitc");
    b.wire([esp2, "gnd1"], [esp, "gnd2"]);
    b.wire([esp2, "gpio19"], [drv, "step"]);
    expect(ofRule(b.design)).toEqual([]);
    for (const r of problems(b.design)) expect(r).toBe("outputs-fighting");
  });

  it("is quiet while the A4988's VDD is unwired (its level isn't known)", () => {
    const { b } = espA4988(null);
    expect(ofRule(b.design)).toEqual([]);
  });

  it("has an id apart from the over-voltage id for the same pins", () => {
    const { b, esp, drv } = espA4988("5v");
    const [v] = ofRule(b.design);
    const keys = [
      pinKey({ part: esp, pin: "gpio18" }),
      pinKey({ part: drv, pin: "step" }),
    ];
    expect(v.id).toBe(warningId("voltage-mismatch", [...keys, "low"]));
    expect(v.id).not.toBe(warningId("voltage-mismatch", keys));
  });
});

// Test parts: a 2.5 V output, a 1.8 V input that isn't 5 V tolerant (2.5 V is
// too much for it), and an input that needs a 3 V high (2.5 V is too little).
const SRC = "https://example.com/test-fixture";
const pinPart = (id: string, pin: PinDef): PartDef => ({
  id,
  name: id,
  category: "Helpers",
  description: "Test fixture.",
  keywords: [],
  priceUsd: 0,
  sources: [SRC],
  pins: [pin],
});
const OUT_25 = pinPart("test-out-25", {
  id: "out",
  label: "OUT",
  kind: "output",
  group: "header",
  side: "left",
  logic: { value: 2.5, source: SRC },
});
const IN_18 = pinPart("test-in-18", {
  id: "in",
  label: "IN",
  kind: "input",
  group: "header",
  side: "left",
  logic: { value: 1.8, source: SRC },
  tolerant5V: false,
});
const needs3 = (estimate: boolean) =>
  pinPart("test-in-3", {
    id: "in",
    label: "IN",
    kind: "input",
    group: "header",
    side: "left",
    logic: { value: 5, source: SRC },
    tolerant5V: true,
    minHigh: { value: 3, source: SRC, estimate },
  });

describe("voltage-mismatch: too low gives way to too high", () => {
  afterEach(() => setTestParts(null));

  function net(withLowVictim: boolean, estimate = false) {
    setTestParts([OUT_25, IN_18, needs3(estimate)]);
    const b = builder();
    const out = b.add("test-out-25");
    const hi = b.add("test-in-3");
    b.wire([out, "out"], [hi, "in"]);
    if (withLowVictim) b.wire([out, "out"], [b.add("test-in-18"), "in"]);
    return b.design;
  }

  it("fires too low on its own", () => {
    const [v] = ofRule(net(false));
    expect(v.id.split(/[:,]/)).toContain("low");
    expect(v.what).toContain("needs at least 3 V");
    expect(v.estimate).toBe(false);
  });

  it("says 'may' when the minimum high is an estimate", () => {
    const [v] = ofRule(net(false, true));
    expect(v.what).toContain("which may need at least about 3 V");
    expect(v.estimate).toBe(true);
  });

  it("leaves the net to the over-voltage warning when that fires: one warning", () => {
    const ws = ofRule(net(true));
    expect(ws).toHaveLength(1);
    expect(ws[0].id.split(/[:,]/)).not.toContain("low");
    expect(ws[0].what).toContain("sends 2.5 V into");
  });
});

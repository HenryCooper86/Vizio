// Rule 2's "too low" branch: a driver whose high is below the lowest level an
// input reads as high (its datasheet minimum high, `minHigh`), one warning per
// driving part and driven part. The over-voltage branch is tested in
// signal.test.ts.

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
    expect(v.id).toBe(warningId("voltage-mismatch", [esp, drv, "low", ...keys]));
    expect(v.id).not.toBe(warningId("voltage-mismatch", keys));
  });
});

// One mistake, one warning: an A4988 with VDD on 5V is one wrong supply wire,
// however many of its inputs the board drives.
describe("voltage-mismatch: one too-low warning per driven part", () => {
  const A4988_INPUTS = ["en", "ms1", "ms2", "ms3", "rst", "slp", "step", "dir"];
  const ESP_PINS = ["gpio16", "gpio17", "gpio18", "gpio19", "gpio21", "gpio22", "gpio23", "gpio13"];

  function espDriving(inputs: string[]) {
    const b = builder();
    const esp = b.add("esp32-devkitc");
    const drv = b.add("a4988");
    b.wire([drv, "vdd"], [esp, "5v"]);
    b.wire([drv, "gnd2"], [esp, "gnd1"]);
    const wires = inputs.map((x, i) => b.wire([esp, ESP_PINS[i]], [drv, x]));
    return { b, esp, drv, wires };
  }

  it("names STEP, DIR and EN in one warning, with one fix", () => {
    const { b, esp, drv, wires } = espDriving(["step", "dir", "en"]);
    expect(problems(b.design)).toEqual(["voltage-mismatch"]);
    const [v] = ofRule(b.design);
    expect(v.what).toBe(
      "ESP32 DevKitC sends a 3.3 V high into A4988 stepper driver's EN, STEP and DIR, which need at least 3.5 V to read it as high.",
    );
    expect(v.fix).toBe(
      "Wire A4988 stepper driver's VDD to ESP32 DevKitC's 3V3 instead (it takes 3–5.5 V).",
    );
    expect(v.parts).toEqual([esp, drv]);
    expect([...v.wires].sort()).toEqual([...wires].sort());
  });

  it("all eight A4988 inputs: one warning, every field within 160 characters in both languages", () => {
    const { b } = espDriving(A4988_INPUTS);
    for (const lang of ["en", "zh"] as const) {
      const ws = runChecks(b.design, lang).filter((w) => w.rule === "voltage-mismatch");
      expect(ws).toHaveLength(1);
      for (const field of [ws[0].what, ws[0].why, ws[0].fix])
        expect(field.length, `${lang}: ${field}`).toBeLessThanOrEqual(160);
    }
    expect(ofRule(b.design)[0].what).toContain("EN, MS1, MS2, MS3, RST, SLP, STEP and DIR");
  });

  it("counts the inputs when a list would run past 160 characters", () => {
    const { b, drv } = espDriving(A4988_INPUTS);
    b.rename(drv, "Stepper driver for the left rear wheel");
    const [v] = ofRule(b.design);
    expect(v.what).toBe(
      "ESP32 DevKitC sends a 3.3 V high into 8 of Stepper driver for the left rear wheel's inputs, which need at least 3.5 V to read it as high.",
    );
  });

  it("names each signal's shifter channel when one board drives two inputs it can't power", () => {
    const b = builder();
    const mod = b.add("rdk-x3-module", { io: "1.8" });
    const drv = b.add("l298n");
    b.wire([drv, "gnd"], [mod, "pin6"]);
    b.wire([mod, "pin11"], [drv, "in1"]);
    b.wire([mod, "pin13"], [drv, "in2"]);
    const ws = ofRule(b.design);
    expect(ws).toHaveLength(1);
    expect(ws[0].what).toBe(
      "RDK X3 Module sends a 1.8 V high into L298N motor driver's IN1 and IN2, which need at least 2.3 V to read it as high.",
    );
    expect(ws[0].fix).toBe(
      "Put the Logic level shifter (4-channel) between them: GPIO17 (pin 11) → LV1, HV1 → IN1; GPIO27 (pin 13) → LV2, HV2 → IN2, with LV on 1.8 V and HV on 5 V.",
    );
  });

  it("never understates the figure: an A4988 and an L298N on one 1.8 V pin each get their own", () => {
    const b = builder();
    const mod = b.add("rdk-x3-module", { io: "1.8" });
    const l298 = b.add("l298n");
    const a4988 = b.add("a4988");
    const uno = b.add("arduino-uno-r3");
    b.wire([a4988, "vdd"], [uno, "5v"]);
    b.wire([a4988, "gnd2"], [uno, "gnd1"]);
    b.wire([uno, "gnd2"], [mod, "pin6"]);
    b.wire([l298, "gnd"], [mod, "pin9"]);
    b.wire([mod, "pin11"], [l298, "in1"]);
    b.wire([mod, "pin11"], [a4988, "step"]);
    const ws = ofRule(b.design);
    expect(ws).toHaveLength(2);
    const of = (part: string) => ws.find((w) => w.parts.includes(part))!;
    expect(of(a4988).what).toContain("A4988 stepper driver's STEP, which needs at least 3.5 V");
    expect(of(l298).what).toContain("L298N motor driver's IN1, which needs at least 2.3 V");
  });

  it("offers the Pico 2's 3V3(OUT), never VSYS (an estimated voltage)", () => {
    const b = builder();
    const pico = b.add("pi-pico-2");
    const drv = b.add("a4988");
    b.wire([drv, "vdd"], [pico, "pin40"]);
    b.wire([drv, "gnd2"], [pico, "pin38"]);
    b.wire([pico, "pin1"], [drv, "step"]);
    const [v] = ofRule(b.design);
    expect(v.fix).toBe(
      "Wire A4988 stepper driver's VDD to Raspberry Pi Pico 2's 3V3(OUT) (pin 36) instead (it takes 3–5.5 V).",
    );
    expect(v.fix).not.toContain("VSYS");
  });
});

describe("voltage-mismatch: the supply pin a too-low fix offers", () => {
  afterEach(() => setTestParts(null));

  // A 3.3 V board with a 5 V pin and three that would each do for VDD: an
  // estimated 4.6 V first, then 4 V, then 3.3 V.
  const supply = (id: string, label: string, value: number, estimate = false): PinDef => ({
    id,
    label,
    kind: "power-out",
    group: "header",
    side: "left",
    volts: { value, source: SRC, estimate },
    maxCurrentMa: { value: 500, source: SRC },
  });
  const BOARD: PartDef = {
    id: "test-33-board",
    name: "Test board",
    category: "Boards",
    description: "Test fixture.",
    keywords: [],
    priceUsd: 0,
    sources: [SRC],
    alwaysPowered: true,
    pins: [
      supply("v5", "5V", 5),
      supply("vest", "VEST", 4.6, true),
      supply("v4", "4V", 4),
      supply("v33", "3V3", 3.3),
      { id: "gnd", label: "GND", kind: "ground", group: "header", side: "left" },
      { id: "io", label: "IO", kind: "io", group: "header", side: "left", logic: { value: 3.3, source: SRC } },
    ],
  };

  it("offers the lowest fitting pin, never one whose voltage is an estimate", () => {
    setTestParts([BOARD]);
    const b = builder();
    const board = b.add("test-33-board");
    const drv = b.add("a4988");
    b.wire([drv, "vdd"], [board, "v5"]);
    b.wire([drv, "gnd2"], [board, "gnd"]);
    b.wire([board, "io"], [drv, "step"]);
    const [v] = ofRule(b.design);
    expect(v.fix).toBe(
      "Wire A4988 stepper driver's VDD to Test board's 3V3 instead (it takes 3–5.5 V).",
    );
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

// R89 overturned: a level shifter channel whose far side (HV1 for LV1, and
// the other way round) has no output, io or shifted pin of its own only
// passes a level through, so the too-low branch doesn't count it as a
// driver. The over-voltage branch still does.
describe("voltage-mismatch: a level shifter channel with nothing on its far side", () => {
  afterEach(() => setTestParts(null));

  // A 3.3 V board with only a 5 V supply pin: no pin fits an A4988's VDD
  // (0.7 × 5 V = 3.5 V is above its 3.3 V high), so the shifter fix is used.
  const BOARD_5V: PartDef = {
    id: "test-5v-only-board",
    name: "Test board",
    category: "Boards",
    description: "Test fixture.",
    keywords: [],
    priceUsd: 0,
    sources: [SRC],
    alwaysPowered: true,
    pins: [
      {
        id: "v5",
        label: "5V",
        kind: "power-out",
        group: "header",
        side: "left",
        volts: { value: 5, source: SRC },
        maxCurrentMa: { value: 500, source: SRC },
      },
      { id: "gnd", label: "GND", kind: "ground", group: "header", side: "left" },
      { id: "io1", label: "IO1", kind: "io", group: "header", side: "left", logic: { value: 3.3, source: SRC } },
      { id: "io2", label: "IO2", kind: "io", group: "header", side: "left", logic: { value: 3.3, source: SRC } },
    ],
  };

  /** The ESP32, an A4988 with VDD on 5V, and a shifter with LV on 3V3 and HV on `hv` (5V). */
  function espShifter(hv = "5v") {
    const b = builder();
    const esp = b.add("esp32-devkitc");
    const drv = b.add("a4988");
    const ls = b.add("level-shifter-bss138");
    b.wire([drv, "vdd"], [esp, "5v"]);
    b.wire([drv, "gnd2"], [esp, "gnd1"]);
    b.wire([ls, "lv"], [esp, "3v3"]);
    b.wire([ls, "hv"], [esp, hv]);
    b.wire([ls, "gnd2"], [esp, "gnd2"]);
    return { b, esp, drv, ls };
  }

  /** The test board, an A4988 with VDD on its 5V, and a shifter with HV on 5V. */
  function boardShifter() {
    setTestParts([BOARD_5V]);
    const b = builder();
    const board = b.add("test-5v-only-board");
    const drv = b.add("a4988");
    const ls = b.add("level-shifter-bss138");
    b.wire([drv, "vdd"], [board, "v5"]);
    b.wire([drv, "gnd2"], [board, "gnd"]);
    b.wire([ls, "hv"], [board, "v5"]);
    b.wire([ls, "gnd1"], [board, "gnd"]);
    return { b, board, drv, ls };
  }

  /** Every too-low fix of the design, in both languages. */
  const lowFixes = (d: Design) =>
    (["en", "zh"] as const).flatMap((lang) =>
      runChecks(d, lang)
        .filter((w) => w.rule === "voltage-mismatch" && w.id.split(/[:,]/).includes("low"))
        .map((w) => w.fix),
    );
  const SELF = /\b([LH]V\d) → \1(?!\d)/;

  it("fires for an ESP32 into LV1 with LV1 on an A4988's STEP (HV1 unwired); the power-pin fix wins", () => {
    const { b, esp, drv, ls } = espShifter();
    const w1 = b.wire([esp, "gpio18"], [ls, "lv1"]);
    const w2 = b.wire([ls, "lv1"], [drv, "step"]);
    expect(problems(b.design)).toEqual(["voltage-mismatch"]);
    const ws = ofRule(b.design);
    expect(ws).toHaveLength(1);
    const [v] = ws;
    expect(v.what).toBe(
      "ESP32 DevKitC's IO18 sends a 3.3 V high into A4988 stepper driver's STEP, which needs at least 3.5 V to read it as high.",
    );
    expect(v.fix).toBe(
      "Wire A4988 stepper driver's VDD to ESP32 DevKitC's 3V3 instead (it takes 3–5.5 V).",
    );
    expect(v.parts).toEqual([esp, drv]);
    expect([...v.wires].sort()).toEqual([w1, w2].sort());
    expect(v.id).toBe(
      warningId("voltage-mismatch", [
        esp,
        drv,
        "low",
        pinKey({ part: esp, pin: "gpio18" }),
        pinKey({ part: drv, pin: "step" }),
      ]),
    );
  });

  it("moves the input from LV1 to HV1 when no power pin fits", () => {
    const { b, board, drv, ls } = boardShifter();
    b.wire([board, "io1"], [ls, "lv1"]);
    b.wire([ls, "lv1"], [drv, "step"]);
    const ws = ofRule(b.design);
    expect(ws).toHaveLength(1);
    expect(ws[0].what).toBe(
      "Test board's IO1 sends a 3.3 V high into A4988 stepper driver's STEP, which needs at least 3.5 V to read it as high.",
    );
    expect(ws[0].fix).toBe("Move A4988 stepper driver's STEP from LV1 to HV1, with HV on 5 V.");
    const [zh] = runChecks(b.design, "zh").filter((w) => w.rule === "voltage-mismatch");
    expect(zh.fix).toBe("把 A4988 stepper driver 的 STEP 从 LV1 改接到 HV1，HV 接 5 V。");
  });

  it("moves two inputs on one channel together", () => {
    const { b, board, drv, ls } = boardShifter();
    b.wire([board, "io1"], [ls, "lv1"]);
    b.wire([ls, "lv1"], [drv, "step"]);
    b.wire([ls, "lv1"], [drv, "dir"]);
    const [v] = ofRule(b.design);
    expect(v.fix).toBe("Move A4988 stepper driver's STEP and DIR from LV1 to HV1, with HV on 5 V.");
  });

  it("moves each input to its own channel's HV pin", () => {
    const { b, board, drv, ls } = boardShifter();
    b.wire([board, "io1"], [ls, "lv1"]);
    b.wire([ls, "lv1"], [drv, "step"]);
    b.wire([board, "io2"], [ls, "lv2"]);
    b.wire([ls, "lv2"], [drv, "dir"]);
    const ws = ofRule(b.design);
    expect(ws).toHaveLength(1);
    expect(ws[0].fix).toBe(
      "Move A4988 stepper driver's STEP from LV1 to HV1 and DIR from LV2 to HV2, with HV on 5 V.",
    );
    const [zh] = runChecks(b.design, "zh").filter((w) => w.rule === "voltage-mismatch");
    expect(zh.fix).toBe(
      "把 A4988 stepper driver 的 STEP 从 LV1 改接到 HV1、DIR 从 LV2 改接到 HV2，HV 接 5 V。",
    );
  });

  it("keeps the shifter copy when HV1 is wired to a pin that doesn't drive it, on a free channel", () => {
    const { b, board, drv, ls } = boardShifter();
    b.wire([board, "io1"], [ls, "lv1"]);
    b.wire([ls, "lv1"], [drv, "step"]);
    b.wire([ls, "hv1"], [drv, "dir"]);
    const ws = ofRule(b.design);
    expect(ws).toHaveLength(1);
    // HV1 is on DIR's net: naming channel 1 would tie STEP to DIR.
    expect(ws[0].fix).toBe(
      "Put the Logic level shifter (4-channel) between them: IO1 → LV2 and HV2 → STEP, with LV on 3.3 V and HV on 5 V.",
    );
    const [zh] = runChecks(b.design, "zh").filter((w) => w.rule === "voltage-mismatch");
    expect(zh.fix).toBe(
      "在它们之间加上 Logic level shifter (4-channel)：IO1 → LV2，HV2 → STEP，LV 接 3.3 V，HV 接 5 V。",
    );
  });

  it("keeps the shifter copy for an HV channel a 3.3 V pin drives directly, on a free channel", () => {
    const { b, board, drv, ls } = boardShifter();
    b.wire([board, "io1"], [ls, "hv1"]);
    b.wire([ls, "hv1"], [drv, "step"]);
    const ws = ofRule(b.design);
    expect(ws).toHaveLength(1);
    expect(ws[0].fix).toBe(
      "Put the Logic level shifter (4-channel) between them: IO1 → LV2 and HV2 → STEP, with LV on 3.3 V and HV on 5 V.",
    );
  });

  it("never names a channel that's already wired, and names no channel when none is free", () => {
    const { b, board, drv, ls } = boardShifter();
    b.wire([board, "io1"], [ls, "hv1"]);
    b.wire([ls, "hv1"], [drv, "step"]);
    b.wire([board, "io2"], [drv, "dir"]);
    // Channels 1 and 3 in use: the two signals get channels 2 and 4.
    b.wire([ls, "lv3"], [drv, "ms1"]);
    const two = ofRule(b.design);
    expect(two).toHaveLength(1);
    expect(two[0].fix).toBe(
      "Put the Logic level shifter (4-channel) between them: IO1 → LV2, HV2 → STEP; IO2 → LV4, HV4 → DIR, with LV on 3.3 V and HV on 5 V.",
    );
    const [zhTwo] = runChecks(b.design, "zh").filter((w) => w.rule === "voltage-mismatch");
    expect(zhTwo.fix).toBe(
      "在它们之间加上 Logic level shifter (4-channel)：IO1 → LV2，HV2 → STEP；IO2 → LV4，HV4 → DIR，LV 接 3.3 V，HV 接 5 V。",
    );
    // Every channel in use: the copy that names none.
    b.wire([ls, "hv2"], [drv, "ms2"]);
    b.wire([ls, "lv4"], [drv, "ms3"]);
    const none = ofRule(b.design);
    expect(none).toHaveLength(1);
    expect(none[0].fix).toBe(
      "Put the Logic level shifter (4-channel) between them, one channel per signal: the sending pin → LV and HV → its input, with LV on 3.3 V and HV on 5 V.",
    );
    for (const w of [...none, ...runChecks(b.design, "zh").filter((x) => x.rule === "voltage-mismatch")])
      expect(w.fix).not.toMatch(/[LH]V\d/);
  });

  it("names a free channel for one input when channel 1 is in use, or none when all are", () => {
    const { b, board, drv, ls } = boardShifter();
    b.wire([board, "io1"], [drv, "step"]);
    b.wire([ls, "lv1"], [drv, "ms1"]);
    expect(ofRule(b.design)[0].fix).toBe(
      "Put the Logic level shifter (4-channel) between them: IO1 → LV2 and HV2 → STEP, with LV on 3.3 V and HV on 5 V.",
    );
    b.wire([ls, "lv2"], [drv, "ms2"]);
    b.wire([ls, "hv3"], [drv, "ms3"]);
    b.wire([ls, "hv4"], [drv, "en"]);
    expect(ofRule(b.design)[0].fix).toBe(
      "Put the Logic level shifter (4-channel) between them, one channel per pin: IO1 → LV and HV → the pin, with LV on 3.3 V and HV on 5 V.",
    );
  });

  /** An Uno's D2 on HV1, and LV1 on an A4988's STEP with VDD on 5V: LV1 drives it at 3.3 V. */
  function unoFarSide() {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const drv = b.add("a4988");
    const ls = b.add("level-shifter-bss138");
    b.wire([drv, "vdd"], [uno, "5v"]);
    b.wire([drv, "gnd2"], [uno, "gnd1"]);
    b.wire([ls, "lv"], [uno, "3v3"]);
    b.wire([ls, "hv"], [uno, "5v"]);
    b.wire([ls, "gnd2"], [uno, "gnd2"]);
    b.wire([uno, "d2"], [ls, "hv1"]);
    const w = b.wire([ls, "lv1"], [drv, "step"]);
    return { b, uno, drv, ls, w };
  }

  it("still warns when the far side has a driver: the Uno's D2 on HV1, LV1 on STEP", () => {
    const { b, drv, ls, w } = unoFarSide();
    expect(problems(b.design)).toEqual(["voltage-mismatch"]);
    const [v] = ofRule(b.design);
    expect(v.id).toBe(
      warningId("voltage-mismatch", [
        ls,
        drv,
        "low",
        pinKey({ part: ls, pin: "lv1" }),
        pinKey({ part: drv, pin: "step" }),
      ]),
    );
    expect(v.what).toBe(
      "Logic level shifter (4-channel)'s LV1 sends a 3.3 V high into A4988 stepper driver's STEP, which needs at least 3.5 V to read it as high.",
    );
    expect(v.why).toBe(
      "Below that, a high can read either way, so A4988 stepper driver can miss signals or act on them at random.",
    );
    expect(v.parts).toEqual([ls, drv]);
    expect(v.wires).toEqual([w]);
    // The Uno's 5 V pin already drives HV1: STEP moves across, beside it.
    expect(v.fix).toBe("Move A4988 stepper driver's STEP from LV1 to HV1, with HV on 5 V.");
    const [zh] = runChecks(b.design, "zh").filter((w) => w.rule === "voltage-mismatch");
    expect(zh.fix).toBe("把 A4988 stepper driver 的 STEP 从 LV1 改接到 HV1，HV 接 5 V。");
  });

  it("counts an io pin on the far side as its driver, with no input on that net", () => {
    const { b, esp, drv, ls } = espShifter();
    const uno = b.add("arduino-uno-r3");
    b.wire([uno, "gnd1"], [esp, "gnd3"]);
    b.wire([uno, "d2"], [ls, "hv1"]);
    b.wire([esp, "gpio18"], [ls, "lv1"]);
    b.wire([ls, "lv1"], [drv, "step"]);
    // Two drivers on LV1's net (IO18 and LV1 itself): quiet, as before.
    expect(ofRule(b.design)).toEqual([]);
  });

  it("moves the pin to the channel's other side: an ESP32 pin on a lone HV1", () => {
    const b = builder();
    const esp = b.add("esp32-devkitc");
    const ls = b.add("level-shifter-bss138");
    b.wire([ls, "lv"], [esp, "3v3"]);
    b.wire([ls, "hv"], [esp, "5v"]);
    b.wire([ls, "gnd2"], [esp, "gnd2"]);
    const w = b.wire([esp, "gpio18"], [ls, "hv1"]);
    expect(problems(b.design)).toEqual(["voltage-mismatch"]);
    const ws = ofRule(b.design);
    expect(ws).toHaveLength(1);
    expect(ws[0]).toEqual({
      id: warningId("voltage-mismatch", [
        pinKey({ part: ls, pin: "hv1" }),
        pinKey({ part: esp, pin: "gpio18" }),
      ]),
      rule: "voltage-mismatch",
      severity: "problem",
      what: "Logic level shifter (4-channel)'s HV1 sends 5 V into ESP32 DevKitC's IO18, which can't take 5 V.",
      why: "Too much voltage can permanently damage IO18, or the whole ESP32 DevKitC.",
      fix: "Move IO18 from HV1 to LV1, with LV on 3.3 V.",
      parts: [ls, esp],
      wires: [w],
      estimate: false,
    });
  });

  /** The powered shifter of the lone-HV1 case, plus an Uno on its own 5 V. */
  function overShifter() {
    const b = builder();
    const esp = b.add("esp32-devkitc");
    const ls = b.add("level-shifter-bss138");
    b.wire([ls, "lv"], [esp, "3v3"]);
    b.wire([ls, "hv"], [esp, "5v"]);
    b.wire([ls, "gnd2"], [esp, "gnd2"]);
    return { b, esp, ls };
  }
  const overFixes = (d: Design) =>
    (["en", "zh"] as const).flatMap((lang) =>
      runChecks(d, lang)
        .filter((w) => w.rule === "voltage-mismatch")
        .map((w) => w.fix),
    );

  it("an over-voltage fix from a shifter channel with LV1 wired: per-signal, no pin names", () => {
    const { b, esp, ls } = overShifter();
    b.wire([esp, "gpio18"], [ls, "hv1"]);
    b.wire([esp, "gpio19"], [ls, "lv1"]);
    const fixes = overFixes(b.design);
    expect(fixes.length).toBeGreaterThan(0);
    for (const f of fixes) expect(f).not.toMatch(/\b([LH]V\d) → \1(?!\d)/);
    const [v] = ofRule(b.design);
    expect(v.fix).toBe(
      "Put the Logic level shifter (4-channel) between them, one channel per signal: the sending pin → HV and the receiving pin → LV, with HV on 5 V and LV on 3.3 V.",
    );
  });

  it("an LV-side sender is never told to move to HV: LV on 5 V, ESP32 IO18 on LV1", () => {
    const b = builder();
    const esp = b.add("esp32-devkitc");
    const ls = b.add("level-shifter-bss138");
    b.wire([ls, "lv"], [esp, "5v"]);
    b.wire([ls, "hv"], [esp, "5v"]);
    b.wire([ls, "gnd2"], [esp, "gnd2"]);
    b.wire([esp, "gpio18"], [ls, "lv1"]);
    const ws = ofRule(b.design);
    expect(ws).toHaveLength(1);
    expect(ws[0].what).toContain("LV1");
    const fixes = overFixes(b.design);
    expect(fixes.length).toBeGreaterThan(0);
    for (const f of fixes) {
      expect(f).not.toMatch(/\b([LH]V\d) → \1(?!\d)/);
      expect(f).not.toMatch(/to HV|HV1|改接到/);
    }
    expect(ws[0].fix).toContain("one channel per signal");
  });

  it("a shifter channel sending to two levels gets per-signal copy, no channel named", () => {
    const { b, esp, ls } = overShifter();
    const mod = b.add("rdk-x3-module", { io: "1.8" });
    b.wire([esp, "gpio18"], [ls, "hv1"]);
    b.wire([mod, "pin11"], [ls, "hv1"]);
    const fixes = overFixes(b.design);
    expect(fixes.length).toBeGreaterThan(0);
    for (const f of fixes) {
      expect(f).not.toMatch(/\b([LH]V\d) → \1(?!\d)/);
      expect(f).not.toContain("HV1 →");
      expect(f).not.toContain("HV1 → HV");
    }
    expect(ofRule(b.design).map((w) => w.fix)).toContain(
      "Put the Logic level shifter (4-channel) between them, one channel per signal: the sending pin → HV and the receiving pin → LV, with HV on 5 V and LV on 1.8 V.",
    );
  });

  it("names a free channel when channel 1 is wired: Uno D3 into IO19 beside a working HV1/LV1", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const esp = b.add("esp32-devkitc");
    const ls = b.add("level-shifter-bss138");
    b.wire([uno, "gnd1"], [esp, "gnd1"]);
    b.wire([ls, "lv"], [esp, "3v3"]);
    b.wire([ls, "hv"], [uno, "5v"]);
    b.wire([ls, "gnd2"], [uno, "gnd2"]);
    b.wire([uno, "d2"], [ls, "hv1"]);
    b.wire([ls, "lv1"], [esp, "gpio18"]);
    b.wire([uno, "d3"], [esp, "gpio19"]);
    const ws = ofRule(b.design).filter((w) => w.fix.includes("D3"));
    expect(ws).toHaveLength(1);
    expect(ws[0].fix).toBe(
      "Put the Logic level shifter (4-channel) between them: D3 → HV2 and LV2 → IO19, with HV on 5 V and LV on 3.3 V.",
    );
    const [zh] = runChecks(b.design, "zh").filter((w) => w.rule === "voltage-mismatch" && w.fix.includes("D3"));
    expect(zh.fix).toContain("D3 → HV2");
    expect(zh.fix).toContain("LV2 → IO19");
  });

  it("keeps the channel-1 text with a shifter in the design that is free: Uno D2 into IO18", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const esp = b.add("esp32-devkitc");
    b.add("level-shifter-bss138");
    b.wire([uno, "gnd1"], [esp, "gnd1"]);
    b.wire([uno, "d2"], [esp, "gpio18"]);
    const [v] = ofRule(b.design);
    expect(v.fix).toBe(
      "Put the Logic level shifter (4-channel) between them: D2 → HV1 and LV1 → IO18, with HV on 5 V and LV on 3.3 V.",
    );
  });

  it("never wires a pin to itself in a too-low fix, in either language", () => {
    const designs: Design[] = [unoFarSide().b.design];
    {
      const { b, esp, drv, ls } = espShifter();
      b.wire([esp, "gpio18"], [ls, "lv1"]);
      b.wire([ls, "lv1"], [drv, "step"]);
      designs.push(b.design);
    }
    for (const side of ["lv1", "hv1"]) {
      const { b, board, drv, ls } = boardShifter();
      b.wire([board, "io1"], [ls, side]);
      b.wire([ls, side], [drv, "step"]);
      designs.push(b.design);
    }
    {
      // HV on 3V3 lifts nothing: HV1 sends 3.3 V into STEP, with IO18 on LV1.
      const { b, esp, drv, ls } = espShifter("3v3");
      b.wire([esp, "gpio18"], [ls, "lv1"]);
      b.wire([ls, "hv1"], [drv, "step"]);
      designs.push(b.design);
    }
    for (const d of designs) {
      const fixes = lowFixes(d);
      expect(fixes.length).toBeGreaterThan(0);
      for (const fix of fixes) expect(fix, fix).not.toMatch(SELF);
    }
  });
});

describe("voltage-mismatch: a supply level that is an estimate is judged at its top", () => {
  /** A Pico driving an A4988's STEP and DIR, VDD on `rail` (or a NiMH pack on VSYS and VDD). */
  function picoA4988(rail: "pin39" | "pin40" | "nimh") {
    const b = builder();
    const pico = b.add("pi-pico-2", rail === "nimh" ? { usb: false } : undefined);
    const drv = b.add("a4988");
    b.wire([pico, "pin38"], [drv, "gnd2"]);
    b.wire([pico, "pin1"], [drv, "step"]);
    b.wire([pico, "pin2"], [drv, "dir"]);
    b.wire([drv, "rst"], [drv, "slp"]);
    if (rail === "nimh") {
      const pack = b.add("aa-pack-4", { cells: "nimh" });
      b.wire([pack, "plus"], [pico, "pin39"]);
      b.wire([pack, "plus"], [drv, "vdd"]);
      b.wire([pack, "minus"], [pico, "pin38"]);
    } else {
      b.wire([drv, "vdd"], [pico, rail]);
    }
    return b.design;
  }

  it("VDD on the Pico's VSYS: one 'may' warning at 3.5 V, fixed with 3V3(OUT)", () => {
    const found = ofRule(picoA4988("pin39"));
    expect(found).toHaveLength(1);
    expect(found[0].what).toBe(
      "Raspberry Pi Pico 2 sends a 3.3 V high into A4988 stepper driver's STEP and DIR, which may need at least about 3.5 V to read it as high.",
    );
    expect(found[0].fix).toBe(
      "Wire A4988 stepper driver's VDD to Raspberry Pi Pico 2's 3V3(OUT) (pin 36) instead (it takes 3–5.5 V).",
    );
    expect(found[0].estimate).toBe(true);
  });

  it("VDD on VBUS (a firm 5 V) is unchanged", () => {
    const [w] = ofRule(picoA4988("pin40"));
    expect(w.what).toBe(
      "Raspberry Pi Pico 2 sends a 3.3 V high into A4988 stepper driver's STEP and DIR, which need at least 3.5 V to read it as high.",
    );
    expect(w.estimate).toBe(false);
  });

  it("a 4.8 V NiMH pack on VSYS and VDD is unchanged", () => {
    const [w] = ofRule(picoA4988("nimh"));
    expect(w.what).toBe(
      "Raspberry Pi Pico 2 sends a 3.3 V high into A4988 stepper driver's STEP and DIR, which need at least 3.4 V to read it as high.",
    );
    expect(w.estimate).toBe(false);
  });
});

describe("voltage-mismatch: a switch puts a supply above a pin's limit onto it", () => {
  /** A board and a button: [board pin, button pin] wires. */
  function boardButton(board: string, ...wires: [string, string][]) {
    const b = builder();
    const id = b.add(board);
    const btn = b.add("push-button-6mm");
    for (const [e, p] of wires) b.wire([id, e], [btn, p]);
    return { b, id, btn };
  }
  const all = (d: Design, lang: "en" | "zh" = "en") => runChecks(d, lang);

  it("Pico GP15 to VBUS: one problem, naming the supply and the pin, fixed with GND and the pull-up", () => {
    const { b } = boardButton("pi-pico-2", ["pin20", "p1"], ["pin40", "p3"]);
    const found = all(b.design);
    expect(found.map((w) => [w.rule, w.severity])).toEqual([
      ["voltage-mismatch", "problem"],
    ]);
    const [w] = found;
    expect(w.what).toBe(
      "Pressing Push button (6x6 mm) puts 5 V from Raspberry Pi Pico 2's VBUS (pin 40) onto GP15 (pin 20), which can't take 5 V.",
    );
    expect(w.why).toBe(
      "Too much voltage can permanently damage GP15 (pin 20), or the whole Raspberry Pi Pico 2.",
    );
    expect(w.fix).toBe(
      "Wire the button to GND instead of VBUS (pin 40) and set GP15 (pin 20) to Pin.PULL_UP.",
    );
    expect(w.estimate).toBe(false);
    expect(w.wires).toHaveLength(2);
    const [zh] = all(b.design, "zh");
    expect(zh.what).toBe(
      "按下 Push button (6x6 mm) 会把来自 Raspberry Pi Pico 2 的 VBUS（40 脚）的 5 V 送到 GP15（20 脚）上，它承受不了 5 V。",
    );
    expect(zh.fix).toBe(
      "把按钮改接到 GND（地），不要接 VBUS（40 脚），并在代码里把 GP15（20 脚）设为 Pin.PULL_UP。",
    );
  });

  it("Pico GP15 to VSYS: an estimate, so 'may' and 'about'", () => {
    const { b } = boardButton("pi-pico-2", ["pin20", "p1"], ["pin39", "p3"]);
    const [w] = all(b.design);
    expect(w.rule).toBe("voltage-mismatch");
    expect(w.what).toContain("about 5 V from Raspberry Pi Pico 2's VSYS (pin 39)");
    expect(w.what).toContain("which may not take about 5 V");
    expect(w.why).toContain("may permanently damage");
    expect(w.estimate).toBe(true);
  });

  it("Pi 5 GPIO17 to 5V, ESP32 IO18 to 5V: a problem each, with their own pull-up", () => {
    const pi = boardButton("raspberry-pi-5", ["pin11", "p1"], ["pin2", "p3"]);
    const [p] = all(pi.b.design);
    expect(all(pi.b.design).map((w) => w.rule)).toEqual(["voltage-mismatch"]);
    expect(p.fix).toContain("gpiozero's Button");
    const esp = boardButton("esp32-devkitc", ["gpio18", "p1"], ["5v", "p3"]);
    const [e] = all(esp.b.design);
    expect(all(esp.b.design).map((w) => w.rule)).toEqual(["voltage-mismatch"]);
    expect(e.what).toContain("onto IO18, which can't take 5 V");
    expect(e.fix).toBe("Wire the button to GND instead of 5V and set IO18 to INPUT_PULLUP.");
  });

  it("Uno D2 to a 2S LiPo's +: the Uno's own 5.5 V limit, the supply named with its battery", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const btn = b.add("push-button-6mm");
    const lipo = b.add("lipo-2s");
    b.wire([uno, "d2"], [btn, "p1"]);
    b.wire([lipo, "plus"], [btn, "p3"]);
    const found = all(b.design).filter((w) => w.rule !== "unfinished");
    expect(found.map((w) => w.rule)).toEqual(["voltage-mismatch"]);
    const [w] = found;
    expect(w.what).toContain("8.4 V from 2S LiPo battery's +");
    expect(w.what).toContain("onto Arduino Uno R3's D2, which can't take 8.4 V");
    expect(w.fix).toBe(
      "Wire the button to GND instead of 2S LiPo battery's + and set D2 to INPUT_PULLUP.",
    );
  });

  it("a relay with COM on GP15, NO on VBUS and NC on GND: fires, naming VBUS", () => {
    const b = builder();
    const pico = b.add("pi-pico-2");
    const relay = b.add("relay-module-5v-1ch");
    b.wire([pico, "pin20"], [relay, "com"]);
    b.wire([pico, "pin40"], [relay, "no"]);
    b.wire([pico, "pin38"], [relay, "nc"]);
    const found = all(b.design).filter((w) => w.rule === "voltage-mismatch");
    expect(found).toHaveLength(1);
    expect(found[0].what).toBe(
      "When 5 V relay module (1 channel) switches on, its COM joins NO and puts 5 V from Raspberry Pi Pico 2's VBUS (pin 40) onto GP15 (pin 20), which can't take 5 V.",
    );
    expect(found[0].fix).toContain("Wire the relay's contact to GND instead of VBUS (pin 40)");
    expect(all(b.design).filter((w) => w.rule === "pin-capability")).toEqual([]);
  });

  it("no pin-capability warning beside it, and an input-only ESP32 pin gets no floating warning", () => {
    const { b } = boardButton("esp32-devkitc", ["gpio34", "p1"], ["5v", "p3"]);
    const found = all(b.design);
    expect(found.map((w) => w.rule)).toEqual(["voltage-mismatch"]);
  });

  it("every field stays within 160 characters on every board pin and rail", () => {
    let checked = 0;
    for (const board of ["arduino-uno-r3", "pi-pico-2", "esp32-devkitc", "raspberry-pi-5"])
      for (const sw of ["push-button-6mm", "relay-module-5v-1ch"])
        for (const lang of ["en", "zh"] as const) {
          const b = builder();
          const id = b.add(board);
          const s = b.add(sw);
          const [x, y] = sw === "push-button-6mm" ? ["p1", "p3"] : ["com", "no"];
          const pin = { "arduino-uno-r3": "d2", "pi-pico-2": "pin20", "esp32-devkitc": "gpio18", "raspberry-pi-5": "pin11" }[board]!;
          const rail = { "arduino-uno-r3": "vin", "pi-pico-2": "pin39", "esp32-devkitc": "5v", "raspberry-pi-5": "pin2" }[board]!;
          b.wire([id, pin], [s, x]);
          b.wire([id, rail], [s, y]);
          for (const w of runChecks(b.design, lang).filter((v) => v.rule === "voltage-mismatch")) {
            checked++;
            for (const t of [w.what, w.why, w.fix]) expect(t.length, t).toBeLessThanOrEqual(160);
          }
        }
    expect(checked).toBeGreaterThan(0);
  });

  describe("stays quiet", () => {
    it("Uno D2 to the Uno's 5V: the to-finish note only, unchanged", () => {
      const { b } = boardButton("arduino-uno-r3", ["d2", "p1"], ["5v", "p3"]);
      expect(all(b.design).map((w) => [w.rule, w.severity])).toEqual([
        ["pin-capability", "todo"],
      ]);
    });
    it("a Pico on battery (USB off): VBUS isn't live", () => {
      const b = builder();
      const pico = b.add("pi-pico-2", { usb: false });
      const btn = b.add("push-button-6mm");
      b.wire([pico, "pin20"], [btn, "p1"]);
      b.wire([pico, "pin40"], [btn, "p3"]);
      expect(all(b.design).filter((w) => w.rule === "voltage-mismatch")).toEqual([]);
    });
    it("the far side on GND, unwired, or a button across VBUS and GND (rule 12's)", () => {
      const gnd = boardButton("pi-pico-2", ["pin20", "p1"], ["pin38", "p3"]);
      expect(all(gnd.b.design).filter((w) => w.rule === "voltage-mismatch")).toEqual([]);
      const open = boardButton("pi-pico-2", ["pin20", "p1"]);
      expect(all(open.b.design).filter((w) => w.rule === "voltage-mismatch")).toEqual([]);
      // A relay joining VBUS (COM) to GND (NO) is rule 12's, even with GP15 on NC.
      const b = builder();
      const pico = b.add("pi-pico-2");
      const relay = b.add("relay-module-5v-1ch");
      b.wire([pico, "pin40"], [relay, "com"]);
      b.wire([pico, "pin38"], [relay, "no"]);
      b.wire([pico, "pin20"], [relay, "nc"]);
      const rules = all(b.design).map((w) => w.rule);
      expect(rules).toContain("switch-short");
      expect(rules).not.toContain("voltage-mismatch");
    });
    it("a pin whose net also holds an output", () => {
      const { b, id } = boardButton("pi-pico-2", ["pin20", "p1"], ["pin40", "p3"]);
      const ir = b.add("tcrt5000");
      b.wire([ir, "do"], [id, "pin20"]);
      expect(all(b.design).filter((w) => w.rule === "voltage-mismatch")).toEqual([]);
    });
    it("a tolerant5V pin with no stated maximum, through a button to a 7.4 V LiPo", () => {
      const SRC = "https://example.com/test-fixture";
      setTestParts([
        {
          id: "test-tolerant",
          name: "Test board",
          category: "Boards",
          description: "Test fixture.",
          keywords: [],
          priceUsd: 0,
          sources: [SRC],
          alwaysPowered: true,
          pins: [
            { id: "io", label: "IO", kind: "io", group: "header", side: "left", logic: { value: 3.3, source: SRC }, tolerant5V: true },
          ],
        },
      ]);
      try {
        const b = builder();
        const board = b.add("test-tolerant");
        const btn = b.add("push-button-6mm");
        const lipo = b.add("lipo-2s");
        b.wire([board, "io"], [btn, "p1"]);
        b.wire([lipo, "plus"], [btn, "p3"]);
        expect(all(b.design).filter((w) => w.rule === "voltage-mismatch")).toEqual([]);
      } finally {
        setTestParts(null);
      }
    });
    it("a pull-up input on the pin's net (another level-setter): an OLED's SDA beside a Pico GP", () => {
      const { b, id } = boardButton("pi-pico-2", ["pin20", "p1"], ["pin40", "p3"]);
      const oled = b.add("ssd1306-oled-i2c");
      b.wire([oled, "sda"], [id, "pin20"]);
      expect(all(b.design).filter((w) => w.rule === "voltage-mismatch")).toEqual([]);
    });
    it("a pin whose level isn't known", () => {
      const SRC = "https://example.com/test-fixture";
      setTestParts([
        {
          id: "test-no-level",
          name: "Test board",
          category: "Boards",
          description: "Test fixture.",
          keywords: [],
          priceUsd: 0,
          sources: [SRC],
          alwaysPowered: true,
          pins: [
            { id: "v5", label: "5V", kind: "power-out", group: "header", side: "left", volts: { value: 5, source: SRC } },
            { id: "io", label: "IO", kind: "io", group: "header", side: "left", tolerant5V: false },
          ],
        },
      ]);
      try {
        const b = builder();
        const board = b.add("test-no-level");
        const btn = b.add("push-button-6mm");
        b.wire([board, "io"], [btn, "p1"]);
        b.wire([board, "v5"], [btn, "p3"]);
        expect(all(b.design).filter((w) => w.rule === "voltage-mismatch")).toEqual([]);
      } finally {
        setTestParts(null);
      }
    });
  });
});

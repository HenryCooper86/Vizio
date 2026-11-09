// The SSD1306 OLED, the HC-05 Bluetooth module, the 5 V relay module and the
// A4988 with a NEMA 17 stepper, run
// against all the rules.

import { describe, expect, it } from "vitest";
import { wireFlow } from "./flow";
import { runChecks } from "./index";
import { powerBudget } from "../tables/powerBudget";
import { NAME_MAX } from "../design/types";
import { builder } from "./testing";

const rules = (d: Parameters<typeof runChecks>[0]) =>
  runChecks(d).map((w) => w.rule);

describe("HC-05", () => {
  function unoHc() {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const hc = b.add("hc05-bluetooth");
    b.wire([hc, "vcc"], [uno, "5v"]);
    b.wire([hc, "gnd"], [uno, "gnd1"]);
    // TXD is required; D2 is a SoftwareSerial pin, so it raises nothing.
    b.wire([hc, "txd"], [uno, "d2"]);
    return { b, uno, hc };
  }

  it("Uno D1 into RXD gives exactly one voltage warning", () => {
    const { b, uno, hc } = unoHc();
    b.wire([uno, "d1"], [hc, "rxd"]);
    expect(rules(b.design)).toEqual(["voltage-mismatch"]);
  });

  it("Uno D1 through the level shifter into RXD is clean", () => {
    const { b, uno, hc } = unoHc();
    const ls = b.add("level-shifter-bss138");
    b.wire([ls, "hv"], [uno, "5v"]);
    b.wire([ls, "lv"], [uno, "3v3"]);
    b.wire([ls, "gnd1"], [uno, "gnd2"]);
    b.wire([ls, "gnd2"], [uno, "gnd2"]);
    b.wire([uno, "d1"], [ls, "hv1"]);
    b.wire([ls, "lv1"], [hc, "rxd"]);
    expect(runChecks(b.design)).toEqual([]);
  });

  it("RXD on an ordinary Uno pin (D3) raises no capability warning", () => {
    const { b, uno, hc } = unoHc();
    b.wire([uno, "d3"], [hc, "rxd"]);
    expect(rules(b.design)).not.toContain("pin-capability");
  });
});

describe("SSD1306 OLED", () => {
  function unoOled() {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const oled = b.add("ssd1306-oled-i2c");
    b.wire([oled, "vcc"], [uno, "5v"]);
    b.wire([oled, "gnd"], [uno, "gnd1"]);
    return { b, uno, oled };
  }

  it("on A4/A5 with 5V and GND is clean", () => {
    const { b, uno, oled } = unoOled();
    b.wire([oled, "sda"], [uno, "a4"]);
    b.wire([oled, "scl"], [uno, "a5"]);
    expect(runChecks(b.design)).toEqual([]);
  });

  it("SDA on D7 gives a capability warning", () => {
    const { b, uno, oled } = unoOled();
    b.wire([oled, "sda"], [uno, "d7"]);
    b.wire([oled, "scl"], [uno, "a5"]);
    expect(rules(b.design)).toEqual(["pin-capability"]);
  });
});

describe("5 V relay module", () => {
  function unoRelay() {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const relay = b.add("relay-module-5v-1ch");
    b.wire([relay, "in"], [uno, "d7"]);
    b.wire([relay, "vcc"], [uno, "5v"]);
    b.wire([relay, "gnd"], [uno, "gnd1"]);
    return { b, uno, relay };
  }

  it("IN on D7, VCC on 5V, GND is clean", () => {
    const { b } = unoRelay();
    expect(runChecks(b.design)).toEqual([]);
  });

  it("COM on the Uno 5V and NO on GND is a switch short, and is not flagged by switch-same-side", () => {
    const { b, uno, relay } = unoRelay();
    b.wire([relay, "com"], [uno, "5v"]);
    b.wire([relay, "no"], [uno, "gnd2"]);
    expect(rules(b.design)).toEqual(["switch-short"]);
  });

  it("wireFlow leaves the COM and NO nets still", () => {
    const { b, uno, relay } = unoRelay();
    const com = b.wire([relay, "com"], [uno, "5v"]);
    const no = b.wire([relay, "no"], [uno, "gnd2"]);
    const flow = wireFlow(b.design);
    expect(flow.has(com)).toBe(false);
    expect(flow.has(no)).toBe(false);
  });
});

describe("A4988 and NEMA 17", () => {
  // Uno + A4988 + NEMA 17 on a 6xAA pack, wired the way the maker's guides do.
  function stepperRig() {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const drv = b.add("a4988");
    const motor = b.add("nema17-stepper");
    const pack = b.add("aa-pack-6");
    b.wire([pack, "plus"], [drv, "vmot"]);
    b.wire([pack, "minus"], [drv, "gnd1"]);
    b.wire([drv, "gnd2"], [uno, "gnd1"]);
    b.wire([drv, "vdd"], [uno, "5v"]);
    b.wire([uno, "d3"], [drv, "step"]);
    b.wire([uno, "d4"], [drv, "dir"]);
    // RST joined to SLP on the same part, and SLP to a logic-high pin (D5).
    b.wire([drv, "rst"], [drv, "slp"]);
    b.wire([drv, "slp"], [uno, "d5"]);
    b.wire([drv, "out1a"], [motor, "a1"]);
    b.wire([drv, "out1b"], [motor, "a2"]);
    b.wire([drv, "out2a"], [motor, "b1"]);
    b.wire([drv, "out2b"], [motor, "b2"]);
    return { b, uno, drv, motor, pack };
  }

  it("the full rig on a 6xAA pack ends with no warnings", () => {
    const { b } = stepperRig();
    expect(runChecks(b.design)).toEqual([]);
  });

  it("VMOT on a 4xAA pack says it may be too low", () => {
    const b = builder();
    const drv = b.add("a4988");
    const pack = b.add("aa-pack-4");
    b.wire([pack, "plus"], [drv, "vmot"]);
    b.wire([pack, "minus"], [drv, "gnd1"]);
    const w = runChecks(b.design).filter((x) => x.rule === "power-wrong-place");
    expect(w).toHaveLength(1);
    expect(JSON.stringify(w[0])).toContain("may be too low");
  });

  it("a NEMA 17 coil pin on Uno D8 gives motor-on-pin", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const motor = b.add("nema17-stepper");
    b.wire([uno, "d8"], [motor, "a1"]);
    expect(rules(b.design)).toContain("motor-on-pin");
  });

  it("an unwired RST and SLP are one todo with the to-finish fix", () => {
    const b = builder();
    b.add("a4988");
    const todo = runChecks(b.design).find(
      (w) => w.rule === "unfinished" && JSON.stringify(w).includes("RST"),
    );
    expect(JSON.stringify(todo)).toContain(
      "Wire RST to SLP's net, or both to a board pin you set HIGH in code.",
    );
  });

  it("the Power tab lists the stepper once", () => {
    const { b, motor } = stepperRig();
    const loads = powerBudget(b.design).flatMap((blk) => blk.loads);
    expect(loads.filter((l) => l.part === motor)).toHaveLength(1);
  });
});

describe("shifter channel that drives nothing (rule 7 note)", () => {
  function rig() {
    const b = builder();
    const esp = b.add("esp32-devkitc");
    const uno = b.add("arduino-uno-r3");
    const ls = b.add("level-shifter-bss138");
    const drv = b.add("a4988");
    b.wire([ls, "lv"], [esp, "3v3"]);
    b.wire([ls, "hv"], [esp, "5v"]);
    b.wire([ls, "gnd1"], [esp, "gnd1"]);
    return { b, esp, uno, ls, drv };
  }
  const notes = (d: Parameters<typeof runChecks>[0], ls: string) =>
    runChecks(d).filter(
      (w) =>
        w.rule === "unfinished" &&
        w.id.includes(ls) &&
        /,(lv|hv)\d$/.test(w.id),
    );

  it("LV1 to STEP with HV1 unwired: one todo naming both pins", () => {
    const { b, ls, drv } = rig();
    b.wire([ls, "lv1"], [drv, "step"]);
    const found = notes(b.design, ls);
    expect(found).toHaveLength(1);
    expect(found[0].severity).toBe("todo");
    expect(found[0].what).toContain("Nothing drives");
    expect(found[0].what).toContain("LV1");
    expect(found[0].what).toContain("HV1 has nothing wired to it");
    expect(found[0].fix).toContain("Wire HV1");
  });

  it("Chinese note keeps the Latin/Chinese gap before 还没有接线", () => {
    const { b, ls, drv } = rig();
    b.wire([ls, "lv1"], [drv, "step"]);
    const [n] = runChecks(b.design, "zh").filter(
      (w) => w.rule === "unfinished" && /,(lv|hv)\d$/.test(w.id),
    );
    expect(n.what).toContain("HV1 还没有接线");
  });

  it("HV1 to STEP with LV1 unwired", () => {
    const { b, ls, drv } = rig();
    b.wire([ls, "hv1"], [drv, "step"]);
    const found = notes(b.design, ls);
    expect(found).toHaveLength(1);
    expect(found[0].what).toContain("LV1 has nothing wired to it");
  });

  it("stays quiet when a button to GND sits on the far side: the shifter's pull-ups make it an input", () => {
    const { b, esp, ls, drv } = rig();
    const btn = b.add("push-button-6mm");
    b.wire([ls, "lv1"], [drv, "step"]);
    b.wire([ls, "hv1"], [btn, "p1"]);
    b.wire([btn, "p3"], [esp, "gnd2"]);
    expect(notes(b.design, ls)).toEqual([]);
  });

  it("one note, not two, when both sides are undriven inputs", () => {
    const { b, ls, drv } = rig();
    b.wire([ls, "lv1"], [drv, "step"]);
    b.wire([ls, "hv1"], [drv, "dir"]);
    const found = notes(b.design, ls);
    expect(found).toHaveLength(1);
    expect(found[0].what).toContain("LV1 and HV1");
  });

  it("both sides undriven: neutral wording naming both pins", () => {
    const { b, ls, drv } = rig();
    b.wire([ls, "lv1"], [drv, "step"]);
    b.wire([ls, "hv1"], [drv, "dir"]);
    const [n] = notes(b.design, ls);
    expect(n.what).toBe(
      "Nothing drives A4988 stepper driver's STEP and DIR: they sit on Logic level shifter (4-channel)'s LV1 and HV1, and nothing sends a signal into either.",
    );
    expect(n.fix).toBe(
      "Wire a board pin that sends the signal to LV1 or HV1, with that side's rail on the board's level.",
    );
  });

  it("stays within 160 characters with the longest part names", () => {
    const { b, ls, drv } = rig();
    b.wire([ls, "lv1"], [drv, "step"]);
    b.wire([ls, "hv1"], [drv, "dir"]);
    const long = (name: string) => name.padEnd(NAME_MAX, "x");
    const d = {
      ...b.design,
      parts: b.design.parts.map((p) =>
        p.id === ls || p.id === drv ? { ...p, name: long(p.name) } : p,
      ),
    };
    const [n] = notes(d, ls);
    for (const t of [n.what, n.why, n.fix]) expect(t.length).toBeLessThanOrEqual(160);
  });

  it("waits for the rails: LV wired, HV and GND not, only the rails note", () => {
    const b = builder();
    const esp = b.add("esp32-devkitc");
    const ls = b.add("level-shifter-bss138");
    const drv = b.add("a4988");
    b.wire([ls, "lv"], [esp, "3v3"]);
    b.wire([ls, "lv1"], [drv, "step"]);
    expect(notes(b.design, ls)).toEqual([]);
    expect(
      runChecks(b.design).some((w) => w.what.includes("Logic level shifter (4-channel) still needs: HV, GND")),
    ).toBe(true);
  });

  it("is quiet when HV1 goes to an ESP32 IO pin", () => {
    const { b, esp, ls, drv } = rig();
    b.wire([ls, "lv1"], [drv, "step"]);
    b.wire([ls, "hv1"], [esp, "gpio18"]);
    expect(notes(b.design, ls)).toEqual([]);
  });

  it("is quiet when an Uno D2 drives the far side", () => {
    const { b, uno, ls, drv } = rig();
    b.wire([ls, "lv1"], [drv, "step"]);
    b.wire([ls, "hv1"], [uno, "d2"]);
    expect(notes(b.design, ls)).toEqual([]);
  });

  it("is quiet while the shifter is unpowered (only the rails note)", () => {
    const b = builder();
    const ls = b.add("level-shifter-bss138");
    const drv = b.add("a4988");
    b.wire([ls, "lv1"], [drv, "step"]);
    expect(notes(b.design, ls)).toEqual([]);
    expect(
      runChecks(b.design).some((w) => w.what.includes("still needs: LV, HV, GND")),
    ).toBe(true);
  });

  it("leaves an I2C line (pulled-up input) alone", () => {
    const { b, ls } = rig();
    const oled = b.add("ssd1306-oled-i2c");
    b.wire([ls, "lv1"], [oled, "sda"]);
    expect(notes(b.design, ls)).toEqual([]);
  });
});

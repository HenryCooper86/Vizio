// The MG90S, the DRV8825, the 3S LiPo, the 9 V battery, the photoresistor
// module, the IR obstacle sensor and the capacitive soil moisture sensor, run
// against all the rules (rulings R175).

import { describe, expect, it } from "vitest";
import { runChecks } from "./index";
import { readyParts } from "./ready";
import { builder } from "./testing";

const rules = (d: Parameters<typeof runChecks>[0]) => runChecks(d).map((w) => w.rule);
const problems = (d: Parameters<typeof runChecks>[0]) =>
  runChecks(d)
    .filter((w) => w.severity !== "todo")
    .map((w) => w.rule);

describe("DRV8825 and NEMA 17", () => {
  // A board, the driver and the motor on a 12 V supply. RST and SLP share one board pin the code sets HIGH.
  function rig(board = "arduino-uno-r3", high = "d5") {
    const b = builder();
    const uno = b.add(board);
    const drv = b.add("drv8825");
    const motor = b.add("nema17-stepper");
    const supply = b.add("power-supply-12v-5a");
    b.wire([supply, "plus"], [drv, "vmot"]);
    b.wire([supply, "minus"], [drv, "gnd1"]);
    b.wire([drv, "gnd2"], [uno, "gnd1"]);
    b.wire([drv, "rst"], [drv, "slp"]);
    b.wire([drv, "slp"], [uno, high]);
    b.wire([drv, "outa1"], [motor, "a1"]);
    b.wire([drv, "outa2"], [motor, "a2"]);
    b.wire([drv, "outb1"], [motor, "b1"]);
    b.wire([drv, "outb2"], [motor, "b2"]);
    return { b, uno, drv, motor, supply };
  }

  it("the full rig ends with no warnings and every part ready", () => {
    const { b, uno, drv, motor, supply } = rig();
    b.wire([uno, "d3"], [drv, "step"]);
    b.wire([uno, "d4"], [drv, "dir"]);
    const warnings = runChecks(b.design);
    expect(warnings).toEqual([]);
    expect([...readyParts(b.design, warnings)].sort()).toEqual([uno, drv, motor, supply].sort());
  });

  it("a 3.3 V board drives it as it is: 3.3 V is above the 2.2 V it reads as high", () => {
    const { b, uno, drv } = rig("esp32-devkitc", "gpio27");
    b.wire([uno, "gpio25"], [drv, "step"]);
    b.wire([uno, "gpio26"], [drv, "dir"]);
    expect(runChecks(b.design)).toEqual([]);
  });

  it("an unwired RST and SLP are a to-finish note with this board's own fix", () => {
    const b = builder();
    b.add("drv8825");
    const todo = runChecks(b.design).find((w) => w.rule === "unfinished" && JSON.stringify(w).includes("RST"));
    expect(JSON.stringify(todo)).toContain("Wire RST and SLP to a 3.3 V or 5 V pin, or to a board pin you set HIGH in code; one pin can hold both.");
  });

  it("RST and SLP on a 5 V or 3.3 V pin are how Pololu says to hold them high: clean, finished and ready (R176)", () => {
    for (const [board, pin] of [["arduino-uno-r3", "5v"], ["arduino-uno-r3", "3v3"], ["esp32-devkitc", "3v3"]] as const) {
      const { b, uno, drv } = rig(board, board === "esp32-devkitc" ? "gpio27" : "d5");
      b.wire([uno, board === "esp32-devkitc" ? "gpio25" : "d3"], [drv, "step"]);
      // Move RST/SLP from the board pin to the supply pin.
      const d = { ...b.design, wires: b.design.wires.map((w) => (w.a.part === drv && w.a.pin === "slp" && w.b.part === uno ? { ...w, b: { part: uno, pin } } : w)) };
      const warnings = runChecks(d);
      expect(warnings, `${board} ${pin}`).toEqual([]);
      expect(readyParts(d, warnings).has(drv), `${board} ${pin}`).toBe(true);
    }
  });

  it("a supply above Pololu's 5.25 V on RST and SLP is still a supply on signal pins", () => {
    const b = builder();
    const drv = b.add("drv8825");
    const supply = b.add("power-supply-12v-5a");
    b.wire([supply, "plus"], [drv, "vmot"]);
    b.wire([supply, "minus"], [drv, "gnd1"]);
    b.wire([drv, "rst"], [supply, "plus"]);
    b.wire([drv, "slp"], [supply, "plus"]);
    expect(problems(b.design)).toEqual(["power-wrong-place"]);
  });

  it("the A4988's RST and SLP have no such figure: a supply on them stays a problem (R82)", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const drv = b.add("a4988");
    b.wire([drv, "rst"], [uno, "5v"]);
    b.wire([drv, "slp"], [uno, "5v"]);
    expect(problems(b.design)).toContain("power-wrong-place");
  });

  it("RST joined to SLP with nothing holding them high is still unfinished: both are pulled low", () => {
    const loose = builder();
    const d = loose.add("drv8825");
    loose.wire([d, "rst"], [d, "slp"]);
    const todo = runChecks(loose.design).filter((w) => w.rule === "unfinished" && JSON.stringify(w).includes("RST"));
    expect(todo).toHaveLength(1);
  });

  it("FLT read by a board pin raises nothing", () => {
    const { b, uno, drv } = rig();
    b.wire([uno, "d3"], [drv, "step"]);
    b.wire([drv, "flt"], [uno, "d7"]);
    expect(runChecks(b.design)).toEqual([]);
  });

  it("VMOT on a 6×AA pack of NiMH cells (7.2 V) says it may be too low for its 8.2 V", () => {
    const b = builder();
    const drv = b.add("drv8825");
    const pack = b.add("aa-pack-6", { cells: "nimh" });
    b.wire([pack, "plus"], [drv, "vmot"]);
    b.wire([pack, "minus"], [drv, "gnd1"]);
    const w = runChecks(b.design).filter((x) => x.rule === "power-wrong-place");
    expect(w).toHaveLength(1);
    expect(JSON.stringify(w[0])).toContain("may be too low");
  });

  it("a 3S LiPo on VMOT is fine", () => {
    const b = builder();
    const drv = b.add("drv8825");
    const pack = b.add("lipo-3s");
    b.wire([pack, "plus"], [drv, "vmot"]);
    b.wire([pack, "minus"], [drv, "gnd1"]);
    expect(problems(b.design)).toEqual([]);
  });
});

describe("MG90S", () => {
  it("on the USB-powered Uno's 5V it is too much current, as the SG90 is", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const servo = b.add("mg90s");
    b.wire([servo, "vplus"], [uno, "5v"]);
    b.wire([servo, "gnd"], [uno, "gnd1"]);
    b.wire([servo, "signal"], [uno, "d9"]);
    expect(rules(b.design)).toEqual(["too-much-current"]);
  });

  it("on a 4×AA pack with its signal on a PWM pin it is clean and ready", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const servo = b.add("mg90s");
    const pack = b.add("aa-pack-4");
    b.wire([servo, "vplus"], [pack, "plus"]);
    b.wire([servo, "gnd"], [pack, "minus"]);
    b.wire([pack, "minus"], [uno, "gnd1"]);
    b.wire([servo, "signal"], [uno, "d9"]);
    const warnings = runChecks(b.design);
    expect(warnings).toEqual([]);
    expect(readyParts(b.design, warnings).has(servo)).toBe(true);
  });

  it("a 2S LiPo on its V+ is over its 6 V; a 9 V battery is that and too little current as well", () => {
    const on = (type: string) => {
      const b = builder();
      const servo = b.add("mg90s");
      const pack = b.add(type);
      b.wire([servo, "vplus"], [pack, "plus"]);
      b.wire([servo, "gnd"], [pack, "minus"]);
      return problems(b.design);
    };
    expect(on("lipo-2s")).toEqual(["power-wrong-place"]);
    expect(on("battery-9v")).toEqual(["power-wrong-place", "too-much-current"]);
  });
});

describe("the 9 V battery and the 3S LiPo on a board", () => {
  it("a 9 V battery on the Uno's VIN is clean", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3", { usb: false });
    const batt = b.add("battery-9v");
    b.wire([batt, "plus"], [uno, "vin"]);
    b.wire([batt, "minus"], [uno, "gnd1"]);
    expect(problems(b.design)).toEqual([]);
  });

  it("a 3S LiPo on the Uno's VIN is over its 12 V when full (12.6 V)", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3", { usb: false });
    const batt = b.add("lipo-3s");
    b.wire([batt, "plus"], [uno, "vin"]);
    b.wire([batt, "minus"], [uno, "gnd1"]);
    expect(problems(b.design)).toEqual(["power-wrong-place"]);
  });

});

describe("the three sensors", () => {
  it("the photoresistor module on an Uno analog pin is clean and ready", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const ldr = b.add("photoresistor-ky018");
    b.wire([ldr, "vcc"], [uno, "5v"]);
    b.wire([ldr, "gnd"], [uno, "gnd1"]);
    b.wire([ldr, "s"], [uno, "a0"]);
    const warnings = runChecks(b.design);
    expect(warnings).toEqual([]);
    expect(readyParts(b.design, warnings).has(ldr)).toBe(true);
  });

  it("the photoresistor on 5 V into a 3.3 V pin is a voltage mismatch; on 3.3 V it is clean", () => {
    const wire = (supply: string) => {
      const b = builder();
      const esp = b.add("esp32-devkitc");
      const ldr = b.add("photoresistor-ky018");
      b.wire([ldr, "vcc"], [esp, supply]);
      b.wire([ldr, "gnd"], [esp, "gnd1"]);
      b.wire([ldr, "s"], [esp, "gpio34"]);
      return rules(b.design);
    };
    expect(wire("5v")).toEqual(["voltage-mismatch"]);
    expect(wire("3v3")).toEqual([]);
  });

  it("the IR obstacle sensor with EN left alone is clean on an Uno, and EN takes a board output", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const ir = b.add("ir-obstacle-ky032");
    b.wire([ir, "vcc"], [uno, "5v"]);
    b.wire([ir, "gnd"], [uno, "gnd1"]);
    b.wire([ir, "s"], [uno, "d2"]);
    const warnings = runChecks(b.design);
    expect(warnings).toEqual([]);
    expect(readyParts(b.design, warnings).has(ir)).toBe(true);
    b.wire([ir, "en"], [uno, "d3"]);
    expect(runChecks(b.design)).toEqual([]);
  });

  it("the IR obstacle sensor on 5 V into a Pi 5 pin is a voltage mismatch", () => {
    const b = builder();
    const pi = b.add("raspberry-pi-5");
    const ir = b.add("ir-obstacle-ky032");
    b.wire([ir, "vcc"], [pi, "pin2"]);
    b.wire([ir, "gnd"], [pi, "pin6"]);
    b.wire([ir, "s"], [pi, "pin11"]);
    expect(rules(b.design)).toEqual(["voltage-mismatch"]);
  });

  it("the soil sensor's 3.0 V output is safe on a 3.3 V pin even with its supply on 5 V", () => {
    for (const supply of ["5v", "3v3"]) {
      const b = builder();
      const esp = b.add("esp32-devkitc");
      const soil = b.add("soil-moisture-capacitive");
      b.wire([soil, "vcc"], [esp, supply]);
      b.wire([soil, "gnd"], [esp, "gnd1"]);
      b.wire([soil, "aout"], [esp, "gpio34"]);
      const warnings = runChecks(b.design);
      expect(warnings, supply).toEqual([]);
      expect(readyParts(b.design, warnings).has(soil), supply).toBe(true);
    }
  });
});

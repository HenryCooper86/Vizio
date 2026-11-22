// The photoresistor module, the soil moisture sensor, the IR obstacle sensor
// and the DRV8825 through the shells (rulings R175): the Serial Monitor and the
// sketch it mirrors on an Uno, and the Pico 2's example program.

import { describe, expect, it } from "vitest";
import { runChecks } from "../checks";
import { builder } from "../checks/testing";
import type { Design } from "../design/types";
import { pinSetup } from "../export/pinSetup";
import { serialMonitor } from "./arduinoShell";
import { consoleDevices, consoleSketch } from "./arduinoSketch";
import { SOIL_DRY_COUNT, SOIL_WET_COUNT } from "./devices/soilMoisture";
import { simModel } from "./model";
import { exampleProgram } from "./mpy/example";
import type { SimBoard } from "./types";

const open = (d: Design, id: string) => simModel(d, runChecks(d), id);
const knob = (b: SimBoard, partId: string, id: string, v: number | boolean) => b.devices.find((x) => x.part.id === partId)!.device!.setScene(id as never, v);

function uno() {
  const b = builder();
  const board = b.add("arduino-uno-r3");
  const light = b.add("photoresistor-ky018");
  const soil = b.add("soil-moisture-capacitive");
  const ir = b.add("ir-obstacle-ky032");
  for (const p of [light, soil, ir]) {
    b.wire([p, "vcc"], [board, "5v"]);
    b.wire([p, "gnd"], [board, "gnd1"]);
  }
  b.wire([light, "s"], [board, "a0"]);
  b.wire([soil, "aout"], [board, "a1"]);
  b.wire([ir, "s"], [board, "d2"]);
  return { d: { ...b.design, name: "Sensors" }, board, light, soil, ir };
}

describe("Serial Monitor: the three sensors", () => {
  it("are console devices named for what they read, all simulated", () => {
    const { d, board, light, soil, ir } = uno();
    expect(runChecks(d)).toEqual([]);
    expect(consoleDevices(d, board)!.map((x) => [x.kind, x.name, x.partId])).toEqual([
      ["pot", "light", light],
      ["pot", "soil", soil],
      ["pin", "obstacle", ir],
    ]);
    const b = open(d, board);
    expect(b.devices.map((x) => x.why)).toEqual([null, null, null]);
    const sh = serialMonitor(b, d, "en")!;
    expect(sh.run("help").join("\n")).toContain("Devices: light, soil, obstacle");
  });

  it("read light follows the Light knob over the Uno's 10 bits", () => {
    const { d, board, light } = uno();
    const b = open(d, board);
    const sh = serialMonitor(b, d, "en")!;
    knob(b, light, "light", 0);
    expect(sh.run("read light")).toEqual(["light: 0"]);
    knob(b, light, "light", 100);
    expect(sh.run("read light")).toEqual(["light: 1023"]);
  });

  it("read soil gives DFRobot's own readings: 520 in air, 260 in water", () => {
    const { d, board, soil } = uno();
    const b = open(d, board);
    const sh = serialMonitor(b, d, "en")!;
    knob(b, soil, "moisture", 0);
    expect(sh.run("read soil")).toEqual([`soil: ${SOIL_DRY_COUNT}`]);
    knob(b, soil, "moisture", 100);
    expect(sh.run("read soil")).toEqual([`soil: ${SOIL_WET_COUNT}`]);
  });

  it("read obstacle is 1 with a clear path and 0 while something is in range", () => {
    const { d, board, ir } = uno();
    const b = open(d, board);
    const sh = serialMonitor(b, d, "en")!;
    expect(sh.run("read obstacle")).toEqual(["obstacle: 1"]);
    knob(b, ir, "obstacle", true);
    expect(sh.run("read obstacle")).toEqual(["obstacle: 0"]);
  });

  it("the sketch reads the two voltages with analogRead and the obstacle pin with digitalRead", () => {
    const { d, board } = uno();
    const code = consoleSketch(d, board, "en")!.code;
    expect(code).toContain("void read_light()");
    expect(code).toContain("void read_soil()");
    expect(code.match(/analogRead\(/g)!.length).toBeGreaterThanOrEqual(2);
    expect(code).toMatch(/digitalRead\(/);
  });
});

describe("the DRV8825 in the Serial Monitor", () => {
  it("is a stepper device, and the motor turns once RST and SLP are held high", () => {
    const b = builder();
    const board = b.add("arduino-uno-r3");
    const drv = b.add("drv8825");
    const motor = b.add("nema17-stepper");
    const supply = b.add("power-supply-12v-5a");
    b.wire([supply, "plus"], [drv, "vmot"]);
    b.wire([supply, "minus"], [drv, "gnd1"]);
    b.wire([drv, "gnd2"], [board, "gnd1"]);
    b.wire([drv, "rst"], [drv, "slp"]);
    b.wire([drv, "slp"], [board, "d5"]);
    b.wire([board, "d3"], [drv, "step"]);
    b.wire([board, "d4"], [drv, "dir"]);
    b.wire([drv, "outa1"], [motor, "a1"]);
    b.wire([drv, "outa2"], [motor, "a2"]);
    b.wire([drv, "outb1"], [motor, "b1"]);
    b.wire([drv, "outb2"], [motor, "b2"]);
    const d = { ...b.design, name: "Stepper" };
    expect(runChecks(d)).toEqual([]);
    const devices = consoleDevices(d, board)!;
    expect(devices.map((x) => [x.kind, x.name])).toEqual([
      ["stepper", "stepper"],
      ["pin", "pin5"],
    ]);
    const sim = open(d, board);
    const sh = serialMonitor(sim, d, "en")!;
    const angle = () => (sim.visuals().get(motor) as { kind: "stepper"; angle: number }).angle;
    // Asleep: RST and SLP rest low on this board, so steps do nothing yet.
    sh.run("stepper 100");
    expect(angle()).toBe(0);
    sh.run("pin5 1");
    sh.run("stepper 100");
    expect(Math.abs(angle())).toBeCloseTo(180);
  });
});

describe("the Pico 2's example program", () => {
  it("reads the two analog sensors with ADC and the obstacle sensor as a pin", () => {
    const b = builder();
    const board = b.add("pi-pico-2");
    const light = b.add("photoresistor-ky018");
    const soil = b.add("soil-moisture-capacitive");
    const ir = b.add("ir-obstacle-ky032");
    for (const p of [light, soil, ir]) {
      b.wire([p, "vcc"], [board, "pin36"]);
      b.wire([p, "gnd"], [board, "pin38"]);
    }
    b.wire([light, "s"], [board, "pin31"]);
    b.wire([soil, "aout"], [board, "pin32"]);
    b.wire([ir, "s"], [board, "pin20"]);
    const d = { ...b.design, name: "Sensors" };
    expect(runChecks(d)).toEqual([]);
    const code = exampleProgram(open(d, board), pinSetup(d, board, "en")!.code, "en");
    expect(code).toContain("PHOTORESISTOR_KY018_S = 26");
    expect(code).toContain("SOIL_MOISTURE_CAPACITIVE_AOUT = 27");
    expect(code).toContain('print("light", ADC(PHOTORESISTOR_KY018_S).read_u16())');
    expect(code).toContain('print("soil", ADC(SOIL_MOISTURE_CAPACITIVE_AOUT).read_u16())');
    expect(code).toContain('print("obstacle", ir_obstacle_ky032_s.value())');
  });
});

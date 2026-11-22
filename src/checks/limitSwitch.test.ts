// The limit switch (rulings R176): a hand-worked change-over switch whose COM
// joins NO when pressed and NC when released, run against the rules, and read
// by the console.

import { describe, expect, it } from "vitest";
import { serialMonitor } from "../sim/arduinoShell";
import { consoleDevices } from "../sim/arduinoSketch";
import { simModel } from "../sim/model";
import { runChecks } from "./index";
import { readyParts } from "./ready";
import { builder } from "./testing";

describe("the limit switch", () => {
  it("COM to GND and NO to a board pin is clean and ready", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const sw = b.add("limit-switch");
    b.wire([sw, "com"], [uno, "gnd1"]);
    b.wire([sw, "no"], [uno, "d2"]);
    const warnings = runChecks(b.design);
    expect(warnings).toEqual([]);
    expect(readyParts(b.design, warnings).has(sw)).toBe(true);
  });

  it("COM on 5V and NC on GND is a short for as long as it is released", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const sw = b.add("limit-switch");
    b.wire([sw, "com"], [uno, "5v"]);
    b.wire([sw, "nc"], [uno, "gnd1"]);
    const w = runChecks(b.design);
    expect(w.map((x) => x.rule)).toEqual(["switch-short"]);
    expect(w[0].what).toBe("While Limit switch (micro switch) isn't pressed, COM is joined to NC, so Arduino Uno R3's 5V is shorted to GND until something presses it.");
    expect(w[0].fix).toBe("Wire one side of the switch to a board pin, not straight to 5V or GND.");
  });

  it("COM on 5V and NO on GND is a short when pressed, with the switch's own fix", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const sw = b.add("limit-switch");
    b.wire([sw, "com"], [uno, "5v"]);
    b.wire([sw, "no"], [uno, "gnd1"]);
    const w = runChecks(b.design);
    expect(w.map((x) => x.rule)).toEqual(["switch-short"]);
    expect(w[0].what).toBe("Pressing Limit switch (micro switch) joins Arduino Uno R3's 5V to GND: a short.");
    expect(w[0].fix).toBe("Wire one side of the switch to a board pin, not straight to 5V or GND.");
  });

  it("NC from a 5 V supply onto a 3.3 V pin is an over-voltage that is there while it is released", () => {
    const b = builder();
    const esp = b.add("esp32-devkitc");
    const sw = b.add("limit-switch");
    b.wire([sw, "com"], [esp, "gpio18"]);
    b.wire([sw, "nc"], [esp, "5v"]);
    const w = runChecks(b.design).filter((x) => x.severity === "problem");
    expect(w.map((x) => x.rule)).toEqual(["voltage-mismatch"]);
    expect(w[0].what).toContain("While Limit switch (micro switch) isn't pressed, its COM joins NC and keeps 5 V from");
    expect(w[0].fix).toContain("Wire the switch to GND instead of");
  });

  it("on an ESP32 pin with no pull-up it floats while the switch is open", () => {
    const b = builder();
    const esp = b.add("esp32-devkitc");
    const sw = b.add("limit-switch");
    b.wire([sw, "com"], [esp, "gnd1"]);
    b.wire([sw, "no"], [esp, "gpio34"]);
    const w = runChecks(b.design);
    expect(w.map((x) => x.rule)).toEqual(["pin-capability"]);
    expect(w[0].why).toContain("while the switch is open");
  });

  it("the Serial Monitor reads it as a plain level that follows the terminal the pin is on", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const no = b.add("limit-switch");
    const nc = b.add("limit-switch");
    b.wire([no, "com"], [uno, "gnd1"]);
    b.wire([no, "no"], [uno, "d2"]);
    b.wire([nc, "com"], [uno, "gnd1"]);
    b.wire([nc, "nc"], [uno, "d3"]);
    const d = { ...b.design, name: "Switches" };
    expect(runChecks(d)).toEqual([]);
    expect(consoleDevices(d, uno)!.map((x) => [x.kind, x.name])).toEqual([
      ["pin", "switch"],
      ["pin", "switch2"],
    ]);
    const board = simModel(d, runChecks(d), uno);
    const sh = serialMonitor(board, d, "en")!;
    // Released: NO is open (the pull-up reads 1), NC is joined to GND (0).
    expect(sh.run("read switch")).toEqual(["switch: 1"]);
    expect(sh.run("read switch2")).toEqual(["switch2: 0"]);
    for (const x of board.devices) x.device!.setScene("pressed", true);
    expect(sh.run("read switch")).toEqual(["switch: 0"]);
    expect(sh.run("read switch2")).toEqual(["switch2: 1"]);
  });
});

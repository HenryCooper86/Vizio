// Rule 4, everything a supply feeds in normal running (R220).

import { describe, expect, it } from "vitest";
import type { Design } from "../design/types";
import { EXAMPLES } from "../examples";
import { CATALOG } from "../parts/catalog";
import { powerBudget, typicalOver } from "../tables/powerBudget";
import { runChecks } from "./index";
import { builder } from "./testing";

const running = (d: Design) => runChecks(d).filter((w) => w.id.includes(":running"));
/** `drivers` L298Ns, each turning two TT motors, on one supply. */
function robot(supply: string, drivers: number, settings = {}) {
  const b = builder();
  const s = b.add(supply, settings);
  for (let i = 0; i < drivers; i++) {
    const d = b.add("l298n");
    b.wire([s, "plus"], [d, "vs"]);
    b.wire([s, "minus"], [d, "gnd"]);
    for (const [x, y] of [["out1", "out2"], ["out3", "out4"]]) {
      const m = b.add("tt-gear-motor");
      b.wire([d, x], [m, "m1"]);
      b.wire([d, y], [m, "m2"]);
    }
  }
  return { b, s };
}
function onNine(sensor: boolean, pack = "battery-9v") {
  const b = builder();
  const s = b.add(pack);
  const uno = b.add("arduino-uno-r3", { usb: false });
  b.wire([s, "plus"], [uno, "vin"]);
  b.wire([s, "minus"], [uno, "gnd1"]);
  if (sensor) {
    const echo = b.add("hc-sr04");
    b.wire([uno, "5v"], [echo, "vcc"]);
    b.wire([uno, "gnd2"], [echo, "gnd"]);
  }
  return b;
}

describe("a battery too weak for everything it feeds (R220)", () => {
  it("six motors behind three drivers on 6×AA: one problem, counting what goes through the drivers", () => {
    const { b } = robot("aa-pack-6", 3);
    const [w, ...rest] = running(b.design);
    expect(rest).toEqual([]);
    expect(w.severity).toBe("problem");
    expect(w.rule).toBe("too-much-current");
    // 3 × 74 mA for the drivers and 6 × 160 mA for the motors.
    expect(w.what).toMatch(/feeds takes about 1,182 mA in normal running, more than it can give \(about 1,000 mA\)\.$/);
    expect(w.fix).toContain("2S LiPo");
    for (const f of [w.what, w.why, w.fix]) expect(f.length, f).toBeLessThanOrEqual(200);
    expect(new Set(w.parts)).toEqual(new Set(b.design.parts.map((p) => p.id)));
    expect(running(robot("aa-pack-6", 2).b.design)).toEqual([]);
  });

  it("the pack its fix names clears it and raises nothing new", () => {
    for (const [make, from] of [[(p: string) => robot(p, 3).b.design, "aa-pack-6"], [(p: string) => onNine(true, p).design, "battery-9v"]] as const) {
      const said = running(make(from))[0].fix;
      const pack = CATALOG.find((p) => p.category === "Power" && p.id !== from && said.includes(p.name))!;
      const problems = (d: Design) => runChecks(d).filter((w) => w.severity === "problem").map((w) => w.rule);
      expect(problems(make(pack.id)), said).toEqual([]);
    }
  });

  it("an Uno alone on a 9 V battery is quiet; a sensor on its 5V takes it over", () => {
    expect(running(onNine(false).design)).toEqual([]);
    expect(running(onNine(true).design)[0].fix).toContain("6×AA battery pack");
  });

  it("follows a regulator, at the current it takes from the battery", () => {
    const b = builder();
    const s = b.add("battery-9v");
    const buck = b.add("lm2596", { outVolts: 5 });
    const esp = b.add("esp32-devkitc", { usb: false });
    b.wire([s, "plus"], [buck, "in_plus"]);
    b.wire([s, "minus"], [buck, "in_minus"]);
    b.wire([buck, "out_plus"], [esp, "5v"]);
    b.wire([buck, "out_minus"], [esp, "gnd1"]);
    // 110 mA × 5 V / (9 V × 0.73) and the converter's own 5 mA.
    expect(running(b.design)[0].what).toContain("about 89 mA");
  });

  it("leaves a stepper out, in the warning and in the Power tab's line", () => {
    const d = EXAMPLES.find((e) => e.id === "nano-turntable")!.build("en");
    const [pack] = powerBudget(d);
    expect(pack.typicalMa).toBeGreaterThan(pack.canGiveMa!);
    expect(pack.steadyMa).toBeLessThan(100);
    expect(typicalOver(pack)).toBe(false);
    for (const e of EXAMPLES) expect(running(e.build("en")), e.id).toEqual([]);
  });

  it("gives way to rule 4's own warning on the battery, and rule 10 gives way to it", () => {
    // The driver's own draw is already over what a 9 V block gives.
    const own = robot("battery-9v", 1).b.design;
    expect(runChecks(own).filter((w) => w.rule === "too-much-current")).toHaveLength(1);
    expect(running(own)).toEqual([]);
    const flat = runChecks(robot("aa-pack-6", 3, { capacityMah: 500 }).b.design);
    expect(flat.some((w) => w.id.includes(":running"))).toBe(true);
    expect(flat.some((w) => w.rule === "short-runtime")).toBe(false);
  });
});

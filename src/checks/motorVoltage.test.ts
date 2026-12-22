// Rule 3's motor side (R219): a brushed motor on far more volts than it is rated for.

import { describe, expect, it } from "vitest";
import { DRIVER_CHANNELS, MOTOR_WINDINGS } from "../connect/channels";
import { planConnection } from "../connect/plan";
import { EXAMPLES } from "../examples";
import { CATALOG, getPart } from "../parts/catalog";
import { runChecks } from "./index";
import { FAR_OVER } from "./rules/motorVoltage";
import { builder } from "./testing";
import type { Design } from "../design/types";

const FEED: Record<string, [string, string]> = { l298n: ["vs", "gnd"], tb6612fng: ["vm", "gnd1"], drv8833: ["vm", "gnd"], drv8825: ["vmot", "gnd1"] };
/** Motors on a driver's channels, the driver fed from `supply`. */
function car(supply: string, driver: string, motors = ["tt-gear-motor"], settings = {}, driverSettings = {}) {
  const b = builder();
  const s = b.add(supply, settings);
  const d = b.add(driver, driverSettings);
  b.wire([s, "plus"], [d, FEED[driver][0]]);
  b.wire([s, "minus"], [d, FEED[driver][1]]);
  const ids = motors.map((type, i) => {
    const m = b.add(type);
    const [x, y] = DRIVER_CHANNELS[driver].channels[i];
    b.wire([m, "m1"], [d, x]);
    b.wire([m, "m2"], [d, y]);
    return m;
  });
  return { b, s, d, ids };
}
const hot = (d: Design) => runChecks(d).filter((w) => w.rule === "power-wrong-place" && w.id.includes(":rated"));

describe("a motor far over its rated volts (R219)", () => {
  it("a 6 V motor on 12 V through a TB6612FNG: one problem, naming the motor, the driver and the supply", () => {
    const { b, s, d, ids } = car("power-supply-12v-5a", "tb6612fng");
    const [w, ...rest] = hot(b.design);
    expect(rest).toEqual([]);
    expect(w.severity).toBe("problem");
    expect(w.what).toMatch(/^TT gear motor gets 12 V from .* through TB6612FNG motor driver, but is rated for up to 6 V\.$/);
    expect(w.fix).toMatch(/^Power TB6612FNG motor driver's VM from its own 4×AA battery pack and join the grounds, or use motors rated for 12 V\.$/);
    expect(new Set(w.parts)).toEqual(new Set([s, d, ...ids]));
    for (const f of [w.what, w.why, w.fix]) expect(f.length).toBeLessThanOrEqual(160);
  });

  it("names a pack the L298N can take, and its fix clears the warning", () => {
    const { b } = car("power-supply-12v-5a", "l298n");
    expect(hot(b.design)[0].fix).toContain("2S LiPo");
    expect(hot(car("lipo-2s", "l298n").b.design)).toEqual([]);
    expect(hot(car("aa-pack-4", "tb6612fng").b.design)).toEqual([]);
  });

  it("its fix clears it whichever driver it names a pack for", () => {
    for (const driver of ["l298n", "tb6612fng"]) {
      const said = hot(car("power-supply-12v-5a", driver).b.design)[0].fix;
      const pack = CATALOG.find((p) => p.category === "Power" && said.includes(p.name))!;
      const fixed = car(pack.id, driver).b.design;
      expect(runChecks(fixed).filter((w) => w.rule === "power-wrong-place"), `${driver}: ${said}`).toEqual([]);
    }
  });

  it("two motors on one supply are one warning, and the N20 is held to its own 6 V", () => {
    const found = hot(car("lipo-3s", "tb6612fng", ["tt-gear-motor", "n20-encoder-motor"]).b.design);
    expect(found).toHaveLength(1);
    expect(found[0].what).toMatch(/get 11\.1 V .*but are rated for up to 6 V/);
  });

  it("leaves ordinary practice alone: a 2S LiPo or six AA cells on a 6 V motor", () => {
    for (const driver of ["l298n", "tb6612fng"]) for (const pack of ["lipo-2s", "aa-pack-6"]) expect(hot(car(pack, driver).b.design), `${pack} ${driver}`).toEqual([]);
    for (const e of EXAMPLES) expect(hot(e.build("en")), e.id).toEqual([]);
    expect(FAR_OVER * 6).toBe(9);
  });

  it("sees a motor straight on a supply, and through a relay", () => {
    const b = builder();
    const s = b.add("lipo-3s");
    const m = b.add("tt-gear-motor");
    b.wire([s, "minus"], [m, "m2"]);
    expect(hot(b.design)).toEqual([]); // one lead still loose
    const relay = b.add("relay-module-5v-1ch");
    b.wire([s, "plus"], [relay, "com"]);
    b.wire([relay, "no"], [m, "m1"]);
    expect(hot(b.design)).toHaveLength(1);
    const c = builder();
    const pack = c.add("lipo-3s");
    const motor = c.add("tt-gear-motor");
    c.wire([pack, "plus"], [motor, "m1"]);
    c.wire([pack, "minus"], [motor, "m2"]);
    expect(hot(c.design)[0].fix).toContain("supply of about 6 V");
  });

  it("gives way to the warning a supply already has, and says nothing of a stepper", () => {
    // 11.1 V (12.6 V full) is over the DRV8833's own 10.8 V: that is the mistake to fix.
    const over = car("lipo-3s", "drv8833").b.design;
    expect(hot(over)).toEqual([]);
    expect(runChecks(over).filter((w) => w.rule === "power-wrong-place")).toHaveLength(1);
    const b = builder();
    const s = b.add("power-supply-12v-5a");
    const d = b.add("drv8825");
    const m = b.add("nema17-stepper");
    b.wire([s, "plus"], [d, "vmot"]);
    b.wire([s, "minus"], [d, "gnd1"]);
    DRIVER_CHANNELS.drv8825.channels.forEach(([x, y], i) => {
      b.wire([d, x], [m, MOTOR_WINDINGS["nema17-stepper"].windings[i][0]]);
      b.wire([d, y], [m, MOTOR_WINDINGS["nema17-stepper"].windings[i][1]]);
    });
    expect(hot(b.design)).toEqual([]);
  });

  it("every brushed motor says what it is rated for, from one of its sources, and no other part does", () => {
    for (const p of CATALOG) {
      expect(Boolean(p.motorMaxVolts), p.id).toBe(MOTOR_WINDINGS[p.id]?.kind === "dc");
      if (p.motorMaxVolts) expect(p.sources).toContain(p.motorMaxVolts.source);
    }
    expect([getPart("tt-gear-motor")!.motorMaxVolts!.value, getPart("n20-encoder-motor")!.motorMaxVolts!.value]).toEqual([6, 6]);
  });

  it("Connect it for me doesn't put a 6 V motor on a driver that runs from 12 V", () => {
    const { b } = car("power-supply-12v-5a", "tb6612fng", []);
    const m = b.add("tt-gear-motor");
    const plan = planConnection(b.design, m);
    const after = plan.ok ? plan.design : b.design;
    expect(hot(after)).toEqual([]);
  });
});

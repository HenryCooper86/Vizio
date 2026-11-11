// Regressions from the 2026-11-11 audit of the checks.

import { describe, expect, it } from "vitest";
import { CodedError } from "../design/errors";
import { parseDesign } from "../design/schema";
import { runChecks } from "./index";
import { readyParts } from "./ready";
import { builder } from "./testing";

describe("power-wrong-place: the buck converter fix", () => {
  it("is offered when one LM2596 can carry the over-fed load", () => {
    const b = builder();
    const lipo = b.add("lipo-2s");
    const servo = b.add("sg90");
    b.wire([lipo, "plus"], [servo, "vplus"]);
    b.wire([lipo, "minus"], [servo, "gnd"]);
    const w = runChecks(b.design).find((x) => x.rule === "power-wrong-place");
    expect(w?.fix).toContain("LM2596");
  });

  it("is not offered when the load draws more than the LM2596 gives", () => {
    const b = builder();
    const lipo = b.add("lipo-2s");
    const servo = b.add("mg996r"); // 2.5 A against the LM2596's 1.5 A
    b.wire([lipo, "plus"], [servo, "vplus"]);
    b.wire([lipo, "minus"], [servo, "gnd"]);
    const w = runChecks(b.design).find((x) => x.rule === "power-wrong-place");
    expect(w).toBeDefined();
    expect(w?.fix).not.toContain("LM2596");
  });
});

describe("outputs-fighting", () => {
  it("leaves two outputs wired to a supply to power-wrong-place", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const sonar = b.add("hc-sr04");
    const line = b.add("tcrt5000");
    b.wire([uno, "5v"], [sonar, "echo"]);
    b.wire([uno, "5v"], [line, "do"]);
    const rules = runChecks(b.design).filter((w) => w.severity === "problem").map((w) => w.rule);
    expect(rules).toContain("power-wrong-place");
    expect(rules).not.toContain("outputs-fighting");
  });

  it("still fires for two outputs on a plain signal net", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const sonar = b.add("hc-sr04");
    const line = b.add("tcrt5000");
    b.wire([uno, "d2"], [sonar, "echo"]);
    b.wire([uno, "d2"], [line, "do"]);
    expect(runChecks(b.design).map((w) => w.rule)).toContain("outputs-fighting");
  });
});

describe("ready", () => {
  it("an N20 motor on a powered driver is ready without its optional encoder wired, and with it", () => {
    const build = (encoder: boolean) => {
      const b = builder();
      const uno = b.add("arduino-uno-r3");
      const drv = b.add("drv8833");
      const motor = b.add("n20-encoder-motor");
      const pack = b.add("aa-pack-4");
      b.wire([pack, "plus"], [drv, "vm"]);
      b.wire([pack, "minus"], [drv, "gnd"]);
      b.wire([pack, "minus"], [uno, "gnd1"]);
      b.wire([uno, "d5"], [drv, "ain1"]);
      b.wire([uno, "d6"], [drv, "ain2"]);
      b.wire([uno, "d4"], [drv, "slp"]);
      b.wire([drv, "aout1"], [motor, "m1"]);
      b.wire([drv, "aout2"], [motor, "m2"]);
      if (encoder) {
        b.wire([motor, "enc_vcc"], [uno, "5v"]);
        b.wire([motor, "enc_gnd"], [uno, "gnd2"]);
        b.wire([motor, "enc_a"], [uno, "d2"]);
        b.wire([motor, "enc_b"], [uno, "d3"]);
      }
      const warnings = runChecks(b.design);
      return { warnings: warnings.filter((w) => w.severity === "problem").map((w) => w.rule), ready: readyParts(b.design, warnings).has(motor) };
    };
    expect(build(false)).toEqual({ warnings: [], ready: true });
    expect(build(true)).toEqual({ warnings: [], ready: true });
  });
});

describe("parseDesign", () => {
  it("refuses a cable between two ports of one part, as addCable does", () => {
    const b = builder();
    const servo = b.add("sts3215");
    const other = b.add("sts3215");
    const withCable = (to: string) => ({
      ...b.design,
      cables: [{ id: "c1", a: { part: servo, port: "bus1" }, b: { part: to, port: "bus2" } }],
    });
    expect(parseDesign(JSON.parse(JSON.stringify(withCable(other)))).cables).toHaveLength(1);
    expect(() => parseDesign(JSON.parse(JSON.stringify(withCable(servo))))).toThrow(CodedError);
  });
});

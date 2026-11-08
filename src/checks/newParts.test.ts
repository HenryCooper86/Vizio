// The SSD1306 OLED, the HC-05 Bluetooth module and the 5 V relay module, run
// against all the rules.

import { describe, expect, it } from "vitest";
import { wireFlow } from "./flow";
import { runChecks } from "./index";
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

  it("TXD on an ordinary Uno pin raises no capability warning", () => {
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

  it("COM on the Uno 5V and NO on GND raises nothing, and is not flagged by switch-same-side", () => {
    const { b, uno, relay } = unoRelay();
    b.wire([relay, "com"], [uno, "5v"]);
    b.wire([relay, "no"], [uno, "gnd2"]);
    expect(runChecks(b.design)).toEqual([]);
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

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Design } from "../design/types";
import type { PartDef, PinDef } from "../parts/types";
import { runChecks } from "./index";
import { setTestParts } from "../parts/catalog";
import { builder, TEST_5V_LOAD, TEST_BENCH_SUPPLY } from "./testing";
import type { Warning } from "./types";

const ofRule = (d: Design, rule: Warning["rule"]) =>
  runChecks(d).filter((w) => w.rule === rule);
const problems = (d: Design) =>
  runChecks(d).filter((w) => w.severity === "problem");
const todos = (d: Design) => runChecks(d).filter((w) => w.severity === "todo");
const text = (w: Warning) => `${w.what} ${w.why} ${w.fix}`;

describe("power-wrong-place", () => {
  it("fires for a 2S LiPo on the Uno's 5V pin", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const lipo = b.add("lipo-2s");
    const w = b.wire([lipo, "plus"], [uno, "5v"]);
    b.wire([lipo, "minus"], [uno, "gnd1"]);
    const found = ofRule(b.design, "power-wrong-place");
    expect(found).toHaveLength(1);
    const [p] = found;
    expect(p.severity).toBe("problem");
    expect(p.what).toContain("2S LiPo battery's +");
    expect(p.what).toContain("8.4 V");
    expect(p.what).toContain("Arduino Uno R3's 5V");
    expect(p.what).toContain("5.5 V");
    // The board's own pin that takes a LiPo.
    expect(p.fix).toContain("VIN");
    expect(p.fix).toContain("7–12 V");
    expect(p.wires).toEqual([w]);
    expect([...p.parts].sort()).toEqual([uno, lipo].sort());
    expect(p.estimate).toBe(false);
    expect(text(p)).not.toMatch(/\babout\b/);
  });

  it("is quiet for a 2S LiPo on VIN", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3", { usb: false });
    const lipo = b.add("lipo-2s");
    b.wire([lipo, "plus"], [uno, "vin"]);
    b.wire([lipo, "minus"], [uno, "gnd1"]);
    expect(ofRule(b.design, "power-wrong-place")).toEqual([]);
    expect(problems(b.design)).toEqual([]);
  });

  it("fires for a battery on a board signal pin, and nothing else", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const pack = b.add("aa-pack-4");
    b.wire([pack, "plus"], [uno, "d3"]);
    b.wire([pack, "minus"], [uno, "gnd1"]);
    const all = runChecks(b.design);
    expect(all.map((w) => w.rule)).toEqual(["power-wrong-place"]);
    const [p] = all;
    expect(p.what).toContain("4×AA battery pack's +");
    expect(p.what).toContain("Arduino Uno R3's D3");
    expect(p.what).toContain("signal pin");
    expect(p.fix).toContain("D3");
  });

  it("replaces voltage-mismatch for a 5 V supply on an ESP32 pin", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const esp = b.add("esp32-devkitc");
    b.wire([uno, "5v"], [esp, "gpio18"]);
    expect(ofRule(b.design, "voltage-mismatch")).toEqual([]);
    const [p] = ofRule(b.design, "power-wrong-place");
    expect(p.what).toContain("Arduino Uno R3's 5V");
    expect(p.what).toContain("IO18");
  });

  it("fires 'may be too low' for a 4×AA pack on VIN", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3", { usb: false });
    const pack = b.add("aa-pack-4");
    b.wire([pack, "plus"], [uno, "vin"]);
    b.wire([pack, "minus"], [uno, "gnd1"]);
    const found = ofRule(b.design, "power-wrong-place");
    expect(found).toHaveLength(1);
    const [p] = found;
    expect(p.severity).toBe("problem");
    expect(p.what).toContain("may be too low");
    expect(p.what).toContain("6 V");
    expect(p.what).toContain("VIN");
    expect(p.what).toContain("7 V");
    expect(p.fix).toContain("6×AA battery pack");
    expect(p.fix).toContain("2S LiPo battery");
  });

  it("suggests a part's own power pin for a supply on its input", () => {
    const b = builder();
    const servo = b.add("sg90");
    const pack = b.add("aa-pack-4");
    b.wire([pack, "plus"], [servo, "signal"]);
    const [p] = ofRule(b.design, "power-wrong-place");
    expect(p.fix).toBe(
      "Move this wire from Signal to V+, which takes 4.8–6 V.",
    );
  });

  it("suggests a supply already in the design when one is too low", () => {
    const b = builder();
    const esp = b.add("esp32-devkitc");
    const hc = b.add("hc-sr04");
    b.wire([hc, "vcc"], [esp, "3v3"]);
    const [p] = ofRule(b.design, "power-wrong-place");
    expect(p.what).toContain("may be too low");
    expect(p.what).toContain("about 4.5 V");
    expect(p.fix).toBe(
      "Move this wire to ESP32 DevKitC's 5V, which gives 5 V.",
    );
    expect(p.estimate).toBe(true);
  });

  it("fires for two different power sources tied together", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const pack = b.add("aa-pack-4", { cells: "nimh" });
    b.wire([pack, "plus"], [uno, "5v"]);
    b.wire([pack, "minus"], [uno, "gnd1"]);
    const found = ofRule(b.design, "power-wrong-place");
    expect(found).toHaveLength(1);
    expect(found[0].what).toBe(
      "Two power sources are tied together: Arduino Uno R3's 5V at 5 V and 4×AA battery pack's + at 4.8 V.",
    );
  });

  it("is quiet for two 5 V rails on one net", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    // Off USB: Espressif allows one way in at a time (R217).
    const esp = b.add("esp32-devkitc", { usb: false });
    b.wire([uno, "5v"], [esp, "5v"]);
    b.wire([uno, "gnd1"], [esp, "gnd1"]);
    expect(problems(b.design)).toEqual([]);
  });
});

// I6: the level shifter's rails swapped.
describe("power-wrong-place: level shifter rails swapped", () => {
  function swapped() {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const esp = b.add("esp32-devkitc");
    const hc = b.add("hc-sr04");
    const ls = b.add("level-shifter-bss138");
    b.wire([hc, "vcc"], [uno, "5v"]);
    b.wire([hc, "gnd"], [uno, "gnd1"]);
    b.wire([esp, "gnd1"], [uno, "gnd2"]);
    const lv = b.wire([ls, "lv"], [uno, "5v"]);
    const hv = b.wire([ls, "hv"], [esp, "3v3"]);
    b.wire([ls, "gnd1"], [uno, "gnd3"]);
    b.wire([hc, "echo"], [ls, "lv1"]);
    b.wire([ls, "hv1"], [esp, "gpio18"]);
    return { b, lv, hv };
  }

  it("fires once and names both rails", () => {
    const { b, lv, hv } = swapped();
    const found = problems(b.design);
    expect(found).toHaveLength(1);
    const [p] = found;
    expect(p.rule).toBe("power-wrong-place");
    expect(p.what).toBe(
      "Logic level shifter (4-channel)'s LV side is at 5 V and its HV side at 3.3 V — they're swapped.",
    );
    expect(p.fix).toBe(
      "Connect the higher voltage (Arduino Uno R3's 5V) to HV and the lower (ESP32 DevKitC's 3V3) to LV.",
    );
    expect([...p.wires].sort()).toEqual([lv, hv].sort());
  });

  it("leaves the 5 V LV channel into the ESP32 to the swap warning", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const esp = b.add("esp32-devkitc");
    const ls = b.add("level-shifter-bss138");
    b.wire([esp, "gnd1"], [uno, "gnd2"]);
    b.wire([ls, "lv"], [uno, "5v"]);
    b.wire([ls, "hv"], [esp, "3v3"]);
    b.wire([ls, "gnd1"], [uno, "gnd3"]);
    b.wire([ls, "lv1"], [esp, "gpio18"]);
    b.wire([ls, "hv1"], [uno, "d4"]);
    const found = problems(b.design);
    expect(found.map((w) => w.rule)).toEqual(["power-wrong-place"]);
    expect(found[0].what).toContain("they're swapped");
  });

  it("is quiet when HV is on 5V and LV on 3V3", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const esp = b.add("esp32-devkitc");
    const ls = b.add("level-shifter-bss138");
    b.wire([ls, "hv"], [uno, "5v"]);
    b.wire([ls, "lv"], [esp, "3v3"]);
    b.wire([ls, "gnd1"], [uno, "gnd1"]);
    b.wire([ls, "gnd2"], [esp, "gnd1"]);
    expect(problems(b.design)).toEqual([]);
  });
});

describe("too-much-current", () => {
  function servoOnUno(type: string) {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const servo = b.add(type);
    const w = b.wire([servo, "vplus"], [uno, "5v"]);
    b.wire([servo, "gnd"], [uno, "gnd1"]);
    b.wire([servo, "signal"], [uno, "d9"]);
    return { b, uno, servo, w };
  }

  // The SG90's 825 mA stall estimate (part data) is above the USB Uno's
  // 400 mA 5V budget, so even one fires.
  it("fires for one SG90 on the USB-powered Uno's 5V", () => {
    const { b, uno, servo, w } = servoOnUno("sg90");
    const found = ofRule(b.design, "too-much-current");
    expect(found).toHaveLength(1);
    const [c] = found;
    expect(c.severity).toBe("problem");
    expect(c.what).toContain("SG90 micro servo's V+");
    expect(c.what).toContain("can draw up to about 825 mA when it stalls");
    expect(c.what).toContain("Arduino Uno R3's 5V");
    expect(c.why).toContain("about 400 mA");
    expect(c.fix).toContain("4×AA battery pack");
    expect(c.fix).toContain("GND");
    expect(c.wires).toEqual([w]);
    expect([...c.parts].sort()).toEqual([uno, servo].sort());
    expect(c.estimate).toBe(true);
  });

  it("fires for two SG90s and adds their draw", () => {
    const { b, uno } = servoOnUno("sg90");
    const s2 = b.add("sg90");
    b.wire([s2, "vplus"], [uno, "5v"]);
    const [c] = ofRule(b.design, "too-much-current");
    expect(c.what).toContain("1,650 mA");
    expect(c.what).toContain("together");
  });

  it("moves enough servos off the board to fit its budget", () => {
    const { b, uno } = servoOnUno("sg90");
    for (let i = 0; i < 2; i++) b.wire([b.add("sg90"), "vplus"], [uno, "5v"]);
    const [c] = ofRule(b.design, "too-much-current");
    expect(c.what).toContain("3 parts on Arduino Uno R3's 5V");
    expect(c.what).toContain("about 2,475 mA");
    expect(c.fix).toContain("these 3 parts");
    expect(c.fix).toContain("at least about 2,475 mA");
  });

  it("fires for one MG996R", () => {
    const { b } = servoOnUno("mg996r");
    const [c] = ofRule(b.design, "too-much-current");
    expect(c.what).toContain("MG996R servo's V+");
    expect(c.what).toContain("can draw up to 2,500 mA when it stalls");
    // The budget is still an estimate.
    expect(c.why).toContain("about 400 mA");
    expect(c.estimate).toBe(true);
  });

  it("is quiet for an HC-SR04 on the Uno's 5V", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const hc = b.add("hc-sr04");
    b.wire([hc, "vcc"], [uno, "5v"]);
    expect(ofRule(b.design, "too-much-current")).toEqual([]);
  });

  it("checks only live sources: a rail fed from outside is a sink", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3", { usb: false });
    const pack = b.add("aa-pack-4");
    const servo = b.add("sg90");
    b.wire([pack, "plus"], [uno, "5v"]);
    b.wire([servo, "vplus"], [uno, "5v"]);
    b.wire([pack, "minus"], [uno, "gnd1"]);
    b.wire([servo, "gnd"], [uno, "gnd2"]);
    // 4×AA (about 1,000 mA) is the only live source; 825 mA fits.
    expect(ofRule(b.design, "too-much-current")).toEqual([]);
  });
});

// I5: a board fed from another board's rail draws its own current.
describe("too-much-current: boards fed from a board", () => {
  it("fires for an ESP32 (USB off) fed from the Uno's 3.3V", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const esp = b.add("esp32-devkitc", { usb: false });
    b.wire([esp, "3v3"], [uno, "3v3"]);
    b.wire([esp, "gnd1"], [uno, "gnd1"]);
    const found = ofRule(b.design, "too-much-current");
    expect(found).toHaveLength(1);
    expect(found[0].what).toBe(
      "ESP32 DevKitC's 3V3 can draw up to about 250 mA, more than Arduino Uno R3's 3.3V can supply.",
    );
    expect(found[0].why).toContain("only 50 mA");
    expect(found[0].estimate).toBe(true);
  });

  it("fires for a Pi (USB off) fed from the Uno's 5V", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const pi = b.add("raspberry-pi-5", { usb: false });
    b.wire([pi, "pin2"], [uno, "5v"]);
    b.wire([pi, "pin6"], [uno, "gnd1"]);
    const found = ofRule(b.design, "too-much-current");
    expect(found).toHaveLength(1);
    expect(found[0].what).toBe(
      "Raspberry Pi 5's 5V (pin 2) can draw up to about 800 mA, more than Arduino Uno R3's 5V can supply.",
    );
  });

  it("counts the Pi's two tied 5V pins once", () => {
    const b = builder();
    const pack = b.add("aa-pack-4", { cells: "nimh" });
    const pi = b.add("raspberry-pi-5", { usb: false });
    b.wire([pi, "pin2"], [pack, "plus"]);
    b.wire([pi, "pin4"], [pack, "plus"]);
    b.wire([pi, "pin6"], [pack, "minus"]);
    // NiMH 4×AA gives about 2,000 mA; one Pi (about 800 mA) fits.
    expect(ofRule(b.design, "too-much-current")).toEqual([]);
  });
});

describe("too-much-current fix copy (M)", () => {
  it("asks for a second pack of the type that's overloaded", () => {
    const b = builder();
    const pack = b.add("aa-pack-4");
    for (let i = 0; i < 2; i++) b.wire([b.add("sg90"), "vplus"], [pack, "plus"]);
    const [c] = ofRule(b.design, "too-much-current");
    expect(c.fix).toBe(
      "Power SG90 micro servo from a second 4×AA battery pack, and wire the new pack's − to 4×AA battery pack's −.",
    );
  });
});

describe("missing-ground", () => {
  function unoToDriver() {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const drv = b.add("l298n");
    const pack = b.add("aa-pack-6");
    b.wire([pack, "plus"], [drv, "vs"]);
    b.wire([drv, "gnd"], [pack, "minus"]);
    const w = b.wire([uno, "d7"], [drv, "in1"]);
    return { b, uno, drv, pack, w };
  }

  it("fires when parts exchange signals without a shared ground", () => {
    const { b, uno, drv, w } = unoToDriver();
    const found = ofRule(b.design, "missing-ground");
    expect(found).toHaveLength(1);
    const [g] = found;
    expect(g.severity).toBe("problem");
    expect(g.what).toContain("Arduino Uno R3");
    expect(g.what).toContain("L298N motor driver");
    expect(g.fix).toBe(
      "Connect a GND pin on Arduino Uno R3 to a GND pin on L298N motor driver.",
    );
    expect(g.wires).toEqual([w]);
    expect([...g.parts].sort()).toEqual([uno, drv].sort());
  });

  it("is quiet once the Uno's GND joins the battery's −", () => {
    const { b, uno, pack } = unoToDriver();
    b.wire([uno, "gnd1"], [pack, "minus"]);
    expect(ofRule(b.design, "missing-ground")).toEqual([]);
  });

  it("gives one warning per pair of parts", () => {
    const { b, uno, drv } = unoToDriver();
    b.wire([uno, "d8"], [drv, "in2"]);
    expect(ofRule(b.design, "missing-ground")).toHaveLength(1);
  });

  it("counts the Pico 2's AGND (pin 33) as the same ground as its GND pins", () => {
    const b = builder();
    const pico = b.add("pi-pico-2");
    const hc = b.add("hc-sr04");
    const drv = b.add("l298n");
    const pack = b.add("aa-pack-6");
    b.wire([pack, "plus"], [drv, "vs"]);
    b.wire([drv, "gnd"], [pack, "minus"]);
    b.wire([pico, "pin40"], [hc, "vcc"]);
    // The sensor is grounded on AGND, the driver on a GND pin, and the two
    // exchange a signal.
    b.wire([hc, "gnd"], [pico, "pin33"]);
    b.wire([pack, "minus"], [pico, "pin38"]);
    b.wire([hc, "echo"], [drv, "in1"]);
    expect(ofRule(b.design, "missing-ground")).toEqual([]);
  });
});

describe("unfinished", () => {
  it("lists a lone HC-SR04's missing pins in one todo, with no problems", () => {
    const b = builder();
    const hc = b.add("hc-sr04");
    const all = runChecks(b.design);
    expect(problems(b.design)).toEqual([]);
    expect(all).toHaveLength(1);
    const [t] = all;
    expect(t.rule).toBe("unfinished");
    expect(t.severity).toBe("todo");
    expect(t.what).toBe(
      "HC-SR04 ultrasonic sensor still needs: VCC, GND, Trig, Echo.",
    );
    expect(t.parts).toEqual([hc]);
    expect(t.wires).toEqual([]);
    expect(t.id).toBe(`unfinished:${hc}`);
  });

  it("drops pins as they get wired", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const hc = b.add("hc-sr04");
    const w = b.wire([hc, "vcc"], [uno, "5v"]);
    b.wire([hc, "echo"], [uno, "d12"]);
    const [t] = todos(b.design);
    expect(t.what).toBe("HC-SR04 ultrasonic sensor still needs: GND, Trig.");
    expect(t.wires).toContain(w);
  });

  it("says an ESP32 with USB off and nothing on 5V/3V3 has no power", () => {
    const b = builder();
    const esp = b.add("esp32-devkitc", { usb: false });
    const all = runChecks(b.design);
    expect(all).toHaveLength(1);
    const [t] = all;
    expect(t.rule).toBe("unfinished");
    expect(t.severity).toBe("todo");
    expect(t.what).toContain("has no power");
    expect(t.what).toContain("ESP32 DevKitC");
    expect(t.fix).toContain("Powered by USB");
    expect(t.parts).toEqual([esp]);
  });

  it("counts a tied GND as wired when another GND in its group is", () => {
    const b = builder();
    const esp = b.add("esp32-devkitc");
    const uno = b.add("arduino-uno-r3");
    const ls = b.add("level-shifter-bss138");
    b.wire([ls, "hv"], [uno, "5v"]);
    b.wire([ls, "lv"], [esp, "3v3"]);
    b.wire([ls, "gnd1"], [uno, "gnd1"]);
    // gnd2 is tied to gnd1, so it isn't listed.
    expect(todos(b.design)).toEqual([]);
  });

  it("says a part has no power when its supply is dead", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3", { usb: false });
    const hc = b.add("hc-sr04");
    b.wire([hc, "vcc"], [uno, "5v"]);
    b.wire([hc, "gnd"], [uno, "gnd1"]);
    b.wire([hc, "trig"], [uno, "d11"]);
    b.wire([hc, "echo"], [uno, "d12"]);
    const found = todos(b.design);
    expect(found.map((t) => t.what).sort()).toEqual([
      "Arduino Uno R3 has no power.",
      "HC-SR04 ultrasonic sensor has no power.",
    ]);
  });

  // R96: rule 4 quotes VSYS at its top, not its nominal 4.7 V.
  it("words a Pico 2's VSYS on an ESP32's 3V3 as up to about 5 V, in both languages", () => {
    const b = builder();
    const pico = b.add("pi-pico-2");
    const esp = b.add("esp32-devkitc");
    b.wire([pico, "pin39"], [esp, "3v3"]);
    for (const [lang, expected] of [
      ["en", "Raspberry Pi Pico 2's VSYS (pin 39) (up to about 5 V) is wired to ESP32 DevKitC's 3V3, which takes at most 3.6 V."],
      ["zh", "（最高约 5 V）"],
    ] as const) {
      const [w] = runChecks(b.design, lang).filter((x) => x.rule === "power-wrong-place");
      expect(w, lang).toBeDefined();
      if (lang === "en") expect(w.what).toBe(expected);
      else expect(w.what).toContain(expected);
    }
  });

  // R67: VSYS can't feed VBUS back through the board's Schottky diode.
  it("says a sensor on a Pico 2's VBUS has no power when the board is fed on VSYS", () => {
    const b = builder();
    const lipo = b.add("lipo-2s");
    const buck = b.add("lm2596"); // default 5.0 V out
    const pico = b.add("pi-pico-2", { usb: false });
    const hc = b.add("hc-sr04");
    b.wire([lipo, "plus"], [buck, "in_plus"]);
    b.wire([lipo, "minus"], [buck, "in_minus"]);
    b.wire([buck, "out_plus"], [pico, "pin39"]);
    b.wire([buck, "out_minus"], [pico, "pin38"]);
    b.wire([hc, "vcc"], [pico, "pin40"]);
    b.wire([hc, "gnd"], [pico, "pin33"]);
    b.wire([hc, "trig"], [pico, "pin1"]);
    b.wire([hc, "echo"], [pico, "pin2"]);
    expect(problems(b.design)).toEqual([]);
    expect(todos(b.design).map((t) => t.what)).toEqual([
      "HC-SR04 ultrasonic sensor has no power.",
    ]);
  });
});

// R22: real wiring that should raise no problems with every rule running.
describe("quiet regressions (all rules)", () => {
  it("HC-SR04 on Uno 5V/GND, Echo → D12, Trig → D11", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const hc = b.add("hc-sr04");
    b.wire([hc, "vcc"], [uno, "5v"]);
    b.wire([hc, "gnd"], [uno, "gnd1"]);
    b.wire([hc, "echo"], [uno, "d12"]);
    b.wire([hc, "trig"], [uno, "d11"]);
    expect(runChecks(b.design)).toEqual([]);
  });

  it("SG90 on Uno D9 powered from its own 4×AA pack with common ground", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const servo = b.add("sg90");
    const pack = b.add("aa-pack-4");
    b.wire([servo, "signal"], [uno, "d9"]);
    b.wire([servo, "vplus"], [pack, "plus"]);
    b.wire([servo, "gnd"], [pack, "minus"]);
    b.wire([uno, "gnd1"], [pack, "minus"]);
    expect(runChecks(b.design)).toEqual([]);
  });

  it("L298N IN1 driven from an ESP32 GPIO with common ground", () => {
    const b = builder();
    const esp = b.add("esp32-devkitc");
    const drv = b.add("l298n");
    const pack = b.add("aa-pack-6");
    b.wire([pack, "plus"], [drv, "vs"]);
    b.wire([drv, "gnd"], [pack, "minus"]);
    b.wire([esp, "gnd1"], [pack, "minus"]);
    b.wire([esp, "gpio25"], [drv, "in1"]);
    expect(problems(b.design)).toEqual([]);
    // IN2–IN4 aren't wired yet.
    expect(todos(b.design).map((t) => t.what)).toEqual([
      "L298N motor driver still needs: IN2, IN3, IN4.",
    ]);
  });

  it("TCRT5000 on ESP32 with VCC on 3V3 and DO → a GPIO", () => {
    const b = builder();
    const esp = b.add("esp32-devkitc");
    const ir = b.add("tcrt5000");
    b.wire([ir, "vcc"], [esp, "3v3"]);
    b.wire([ir, "gnd"], [esp, "gnd1"]);
    b.wire([ir, "do"], [esp, "gpio27"]);
    expect(runChecks(b.design)).toEqual([]);
  });

  it("GY-521 on Uno A4/A5 with VCC on 5V", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const imu = b.add("mpu6050-gy521");
    b.wire([imu, "vcc"], [uno, "5v"]);
    b.wire([imu, "gnd"], [uno, "gnd1"]);
    b.wire([imu, "sda"], [uno, "a4"]);
    b.wire([imu, "scl"], [uno, "a5"]);
    expect(runChecks(b.design)).toEqual([]);
  });
});

describe("power warning copy", () => {
  // One design that trips every rule at least once.
  function messy() {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const esp = b.add("esp32-devkitc");
    const motor = b.add("tt-gear-motor");
    const lipo = b.add("lipo-2s");
    const pack = b.add("aa-pack-4");
    const drv = b.add("l298n");
    const hc = b.add("hc-sr04");
    const hc2 = b.add("hc-sr04");
    const servo = b.add("sg90");
    const big = b.add("mg996r");
    const imu = b.add("mpu6050-gy521");
    b.add("tcrt5000");
    b.wire([motor, "m1"], [uno, "d5"]); // 1
    b.wire([hc, "vcc"], [uno, "5v"]);
    b.wire([hc, "gnd"], [uno, "gnd1"]);
    b.wire([hc, "echo"], [esp, "gpio18"]); // 2 and 5
    b.wire([hc2, "echo"], [esp, "gpio18"]); // 6
    b.wire([lipo, "plus"], [esp, "5v"]); // 3: 8.4 V over 6 V
    b.wire([pack, "plus"], [uno, "d3"]); // 3: supply on a signal pin
    b.wire([servo, "vplus"], [uno, "5v"]); // 4
    b.wire([big, "vplus"], [esp, "3v3"]);
    b.wire([servo, "signal"], [uno, "d4"]); // 8
    b.wire([imu, "sda"], [uno, "d2"]); // 8
    b.wire([drv, "in1"], [uno, "d7"]);
    b.wire([drv, "vs"], [lipo, "plus"]);
    return b.design;
  }

  it("trips every rule", () => {
    expect(new Set(runChecks(messy()).map((w) => w.rule)).size).toBe(8);
  });

  it("keeps every field to one short sentence", () => {
    for (const w of runChecks(messy())) {
      for (const t of [w.what, w.why, w.fix]) {
        expect(t.length).toBeLessThanOrEqual(160);
        expect(t).toMatch(/^[A-Z0-9].*\.$/);
        expect(t).not.toMatch(/\.\s+[A-Z]/);
      }
      expect(w.parts.length).toBeGreaterThan(0);
      if (w.severity === "problem") expect(w.wires.length).toBeGreaterThan(0);
    }
  });

  it("says 'about' or 'may' exactly when a figure is an estimate", () => {
    const all = runChecks(messy());
    expect(all.some((w) => w.estimate)).toBe(true);
    for (const w of all) {
      if (w.estimate) expect(text(w)).toMatch(/\b(about|may)\b/);
      // "about" is only ever used for an estimated figure.
      if (/\babout\b/.test(text(w))) expect(w.estimate).toBe(true);
    }
  });

  it("flags warnings caused by an estimate figure as estimates", () => {
    // SG90 stall (825 mA) and the Uno's USB 5V budget (400 mA) are estimates.
    const sg = ofRule(messy(), "too-much-current").find((w) =>
      w.what.includes("SG90"),
    )!;
    expect(sg.estimate).toBe(true);
    // ESP32 5V accepts up to about 6 V (estimate).
    const lipo = ofRule(messy(), "power-wrong-place").find((w) =>
      w.what.includes("2S LiPo"),
    )!;
    expect(lipo.estimate).toBe(true);
    expect(lipo.what).toContain("about 6 V");
  });
});

// C1: a supply wired straight to ground is a short, and reported once.
describe("shorts and reversed polarity", () => {
  const shorts = (d: Design) =>
    problems(d).filter((w) => w.what.includes("wired straight to ground"));

  it("fires for a LiPo's + on its own −", () => {
    const b = builder();
    const lipo = b.add("lipo-2s");
    const w = b.wire([lipo, "plus"], [lipo, "minus"]);
    const found = problems(b.design);
    expect(found).toHaveLength(1);
    const [s] = found;
    expect(s.rule).toBe("power-wrong-place");
    expect(s.what).toBe(
      "2S LiPo battery's + is wired straight to ground (2S LiPo battery's −).",
    );
    expect(s.why).toBe(
      "This is a short circuit: the battery or regulator can overheat, and LiPo packs can catch fire.",
    );
    expect(s.fix).toBe(
      "Remove this wire: power should reach ground only through a part's VCC → GND.",
    );
    expect(s.wires).toEqual([w]);
    expect(s.estimate).toBe(false);
  });

  it("fires for a LiPo's + on the Uno's GND", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const lipo = b.add("lipo-2s");
    b.wire([lipo, "plus"], [uno, "gnd1"]);
    const found = problems(b.design);
    expect(found).toHaveLength(1);
    expect(found[0].what).toBe(
      "2S LiPo battery's + is wired straight to ground (Arduino Uno R3's GND).",
    );
  });

  it("fires for the Uno's 5V on its own GND (USB on)", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    b.wire([uno, "5v"], [uno, "gnd1"]);
    const found = problems(b.design);
    expect(found).toHaveLength(1);
    expect(found[0].what).toBe(
      "Arduino Uno R3's 5V is wired straight to ground (Arduino Uno R3's GND).",
    );
  });

  it("fires once for an HC-SR04 with VCC and GND swapped, no missing-ground", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const hc = b.add("hc-sr04");
    b.wire([hc, "vcc"], [uno, "gnd1"]);
    b.wire([hc, "gnd"], [uno, "5v"]);
    b.wire([hc, "echo"], [uno, "d12"]);
    b.wire([hc, "trig"], [uno, "d11"]);
    const found = problems(b.design);
    expect(found).toHaveLength(1);
    expect(shorts(b.design)).toHaveLength(1);
    expect(found[0].what).toContain("Arduino Uno R3's 5V");
    expect(found[0].what).toContain("HC-SR04 ultrasonic sensor's GND");
    expect(ofRule(b.design, "missing-ground")).toEqual([]);
  });

  it("fires once for a battery reversed on the Uno's VIN/GND", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3", { usb: false });
    const pack = b.add("aa-pack-6");
    b.wire([pack, "plus"], [uno, "gnd1"]);
    b.wire([pack, "minus"], [uno, "vin"]);
    const found = problems(b.design);
    expect(found).toHaveLength(1);
    expect(found[0].what).toContain("6×AA battery pack's +");
    expect(found[0].what).toContain("Arduino Uno R3's GND");
  });

  it("fires for the Uno's 5V on an HC-SR04's Echo output", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const hc = b.add("hc-sr04");
    b.wire([hc, "echo"], [uno, "5v"]);
    const found = problems(b.design);
    expect(found).toHaveLength(1);
    expect(found[0].rule).toBe("power-wrong-place");
    expect(found[0].what).toContain("Arduino Uno R3's 5V");
    expect(found[0].what).toContain("HC-SR04 ultrasonic sensor's Echo");
  });

  it("doesn't fire for two packs in series (one pack's + on the other's −)", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3", { usb: false });
    const a = b.add("aa-pack-6");
    const c = b.add("aa-pack-6");
    b.wire([a, "plus"], [c, "minus"]); // the series link
    b.wire([c, "plus"], [uno, "vin"]);
    b.wire([a, "minus"], [uno, "gnd1"]);
    expect(shorts(b.design)).toEqual([]);
    expect(problems(b.design)).toEqual([]);
  });

  it("still fires for a pack's + on its own −, and on a buck's GND", () => {
    const b = builder();
    const a = b.add("aa-pack-6");
    b.wire([a, "plus"], [a, "minus"]);
    expect(shorts(b.design)).toHaveLength(1);
    const c = builder();
    const pack = c.add("aa-pack-6");
    const buck = c.add("lm2596");
    c.wire([pack, "plus"], [buck, "in_minus"]);
    expect(shorts(c.design)).toHaveLength(1);
  });

  it("never suggests joining grounds that would join a live net", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const hc = b.add("hc-sr04");
    b.wire([hc, "gnd"], [uno, "5v"]);
    b.wire([hc, "trig"], [uno, "d11"]);
    for (const w of runChecks(b.design))
      expect(w.fix).not.toMatch(/Connect a GND pin/);
  });
});

describe("short points at the wire to remove", () => {
  it("highlights the wire to ground, not the supply wire", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const hc = b.add("hc-sr04");
    b.wire([uno, "5v"], [hc, "vcc"]);
    const bad = b.wire([hc, "vcc"], [uno, "gnd1"]);
    const [s] = problems(b.design);
    expect(s.what).toContain("wired straight to ground");
    expect(s.wires).toEqual([bad]);
  });
});

describe("RDK X3 Module U112 jumper (B42)", () => {
  // A 5 V buck on the header's 5V pins, with the 12 V adapter off.
  const fedFromHeader = (u112: boolean) => {
    const b = builder();
    const md = b.add("rdk-x3-module", { supply: false, u112 });
    const buck = b.add("lm2596");
    const bat = b.add("lipo-2s");
    b.wire([bat, "plus"], [buck, "in_plus"]);
    b.wire([bat, "minus"], [buck, "in_minus"]);
    b.wire([buck, "out_plus"], [md, "pin2"]);
    b.wire([buck, "out_minus"], [md, "pin6"]);
    return b.design;
  };

  it("without the jumper (as shipped), the header 5V doesn't power the module", () => {
    const found = runChecks(fedFromHeader(false));
    expect(found.map((w) => [w.rule, w.what])).toEqual([
      ["unfinished", "RDK X3 Module has no power."],
    ]);
  });

  it("with the jumper, the header 5V powers the module and its draw is counted", () => {
    const found = runChecks(fedFromHeader(true));
    expect(found.map((w) => [w.rule, w.what])).toEqual([
      [
        "too-much-current",
        "RDK X3 Module's 5V (pin 2) can draw up to about 3,000 mA, more than LM2596 buck converter's OUT+ can supply.",
      ],
    ]);
    expect(found[0].estimate).toBe(true);
  });
});

describe("RDK boards' own draw on a header 5V feed (B33/B38)", () => {
  // A 5 V buck (1,500 mA) on the header's 5V pins, with USB off.
  const onBuck = (board: "rdk-x3" | "rdk-x5") => {
    const b = builder();
    const brd = b.add(board, { usb: false });
    const buck = b.add("lm2596");
    const bat = b.add("lipo-2s");
    b.wire([bat, "plus"], [buck, "in_plus"]);
    b.wire([bat, "minus"], [buck, "in_minus"]);
    b.wire([buck, "out_plus"], [brd, "pin2"]);
    b.wire([buck, "out_minus"], [brd, "pin6"]);
    return b.design;
  };

  it("an RDK X3 (about 2,500 mA) is too much for an LM2596", () => {
    const found = runChecks(onBuck("rdk-x3"));
    expect(found.map((w) => [w.rule, w.what])).toEqual([
      [
        "too-much-current",
        "RDK X3's 5V (pin 2) can draw up to about 2,500 mA, more than LM2596 buck converter's OUT+ can supply.",
      ],
    ]);
    expect(found[0].estimate).toBe(true);
  });

  it("an RDK X5 (about 4,500 mA) is too much for an LM2596", () => {
    const found = runChecks(onBuck("rdk-x5"));
    expect(found.map((w) => [w.rule, w.what])).toEqual([
      [
        "too-much-current",
        "RDK X5's 5V (pin 2) can draw up to about 4,500 mA, more than LM2596 buck converter's OUT+ can supply.",
      ],
    ]);
    expect(found[0].estimate).toBe(true);
  });

  it("a 5 V supply that gives 3,000 mA is big enough for an RDK X3 (about 2,500 mA)", () => {
    // No catalog part feeds the X3's header with that much, so a test supply.
    const supply = {
      ...TEST_BENCH_SUPPLY,
      id: "test-5v-3a",
      name: "Test 5 V 3 A supply",
      pins: (TEST_BENCH_SUPPLY.pins as PinDef[]).map((p) =>
        p.kind === "power-out"
          ? {
              ...p,
              volts: { ...p.volts!, value: 5 },
              maxCurrentMa: { ...p.maxCurrentMa!, value: 3000 },
            }
          : p,
      ),
    };
    setTestParts([supply]);
    try {
      const b = builder();
      const x3 = b.add("rdk-x3", { usb: false });
      const psu = b.add(supply.id);
      b.wire([psu, "plus"], [x3, "pin2"]);
      b.wire([psu, "minus"], [x3, "pin6"]);
      expect(runChecks(b.design)).toEqual([]);
    } finally {
      setTestParts(null);
    }
  });

  it("the RDK X5 PoE Module (4,500 mA) is big enough for an RDK X5", () => {
    const b = builder();
    const x5 = b.add("rdk-x5", { usb: false });
    const poe = b.add("rdk-x5-poe-module");
    b.cable([poe, "poe"], [x5, "poe"]);
    b.wire([poe, "5v"], [x5, "pin2"]);
    b.wire([poe, "gnd"], [x5, "pin6"]);
    expect(runChecks(b.design)).toEqual([]);
  });
});

// A19: off USB, the Uno's 3.3 V regulator runs from its 5 V, so loads on 3.3V
// count against the 5V budget too (`fedFrom`).
describe("too-much-current: the Uno's 3.3V counts against its 5V on VIN (A19)", () => {
  beforeAll(() => setTestParts([TEST_5V_LOAD]));
  afterAll(() => setTestParts(null));

  /** A VIN-fed Uno (6×AA) with the 110 mA test load on 5V and `load` on 3.3V. */
  function onVin(load: string | null, usb = false) {
    const b = builder();
    const uno = b.add("arduino-uno-r3", { usb });
    const pack = b.add("aa-pack-6");
    b.wire([pack, "plus"], [uno, "vin"]);
    b.wire([pack, "minus"], [uno, "gnd1"]);
    const five = b.add(TEST_5V_LOAD.id);
    b.wire([five, "vcc"], [uno, "5v"]);
    b.wire([five, "gnd"], [uno, "gnd2"]);
    let three: string | undefined;
    if (load) {
      three = b.add(load);
      b.wire([three, "vcc"], [uno, "3v3"]);
      b.wire([three, "gnd"], [uno, "gnd3"]);
    }
    return { b, uno, five, three };
  }

  it("a 3.3 V and a 5 V load together over the 5V budget: one warning naming 5V", () => {
    // 110 mA on 5V + 20 mA on 3.3V = 130 mA, over the 120 mA VIN budget.
    const { b, uno, five, three } = onVin("tcrt5000");
    const found = ofRule(b.design, "too-much-current");
    expect(found).toHaveLength(1);
    const [w] = found;
    expect(w.what).toBe(
      "Test 5 V load's VCC and TCRT5000 IR line sensor's VCC can draw up to 130 mA together, more than Arduino Uno R3's 5V can supply.",
    );
    expect(w.why).toBe(
      "Arduino Uno R3's 5V can supply about 120 mA, including what its 3.3V gives out, and drawing more may make parts reset or damage Arduino Uno R3.",
    );
    expect(w.parts).toEqual([uno, five, three]);
    // Both rails' wires: the 3.3V load's wire is part of the mistake.
    expect(w.wires).toEqual(
      expect.arrayContaining(
        b.design.wires
          .filter((x) => [x.a, x.b].some((e) => e.pin === "3v3"))
          .map((x) => x.id),
      ),
    );
    expect(w.estimate).toBe(true);
  });

  it("a count of parts names both rails when one is on 3.3V", () => {
    // Two 110 mA loads on 5V and the TCRT5000's 20 mA on 3.3V: the count
    // takes in the 3.3V load, so the text names both rails.
    const { b, uno } = onVin("tcrt5000");
    const second = b.add(TEST_5V_LOAD.id);
    b.wire([second, "vcc"], [uno, "5v"]);
    b.wire([second, "gnd"], [uno, "gnd1"]);
    const [w] = ofRule(b.design, "too-much-current");
    expect(w.what).toBe(
      "3 parts on Arduino Uno R3's 5V and 3.3V can draw up to 240 mA together, more than its 5V can supply.",
    );
  });

  it("fed through its 5V pin, the Uno's 3.3V loads count against the outside supply (T5)", () => {
    // A 5 V supply that gives 60 mA: the Uno's own 50 mA fits, but with the
    // TCRT5000's 20 mA on 3.3V (made from 5V) it is 70 mA.
    const small = {
      ...TEST_BENCH_SUPPLY,
      id: "test-5v-60ma",
      name: "Test 5 V supply",
      pins: (TEST_BENCH_SUPPLY.pins as PinDef[]).map((p) =>
        p.kind === "power-out"
          ? {
              ...p,
              volts: { ...p.volts!, value: 5 },
              maxCurrentMa: { ...p.maxCurrentMa!, value: 60 },
            }
          : p,
      ),
    };
    setTestParts([TEST_5V_LOAD, small]);
    try {
      const design = (load: string | null) => {
        const b = builder();
        const uno = b.add("arduino-uno-r3", { usb: false });
        const psu = b.add(small.id);
        b.wire([psu, "plus"], [uno, "5v"]);
        b.wire([psu, "minus"], [uno, "gnd1"]);
        if (load) {
          const three = b.add(load);
          b.wire([three, "vcc"], [uno, "3v3"]);
          b.wire([three, "gnd"], [uno, "gnd2"]);
        }
        return b.design;
      };
      expect(ofRule(design(null), "too-much-current")).toEqual([]);
      const [w] = ofRule(design("tcrt5000"), "too-much-current");
      expect(w).toMatchObject({
        what: "Arduino Uno R3's 5V and TCRT5000 IR line sensor's VCC can draw up to about 70 mA together, more than Test 5 V supply's + can supply.",
        why: "Test 5 V supply's + can supply only 60 mA, including what Arduino Uno R3's 3.3V gives out, and drawing more may make parts reset or damage Test 5 V supply.",
      });
    } finally {
      setTestParts([TEST_5V_LOAD]);
    }
  });

  it("the same loads under budget give none", () => {
    // 110 mA + the MPU-6050's 10 mA = 120 mA, exactly the budget.
    expect(ofRule(onVin("mpu6050-gy521").b.design, "too-much-current")).toEqual(
      [],
    );
    // The 5 V load alone is under it too.
    expect(ofRule(onVin(null).b.design, "too-much-current")).toEqual([]);
  });

  it("on USB the 3.3V load is already taken off the 5V budget", () => {
    expect(
      ofRule(onVin("tcrt5000", true).b.design, "too-much-current"),
    ).toEqual([]);
  });

  it("a load on 3.3V only is counted once", () => {
    // An ESP32 (USB off) on 3.3V is over 3.3V's own 50 mA, and over 5V's
    // 120 mA too: only 3.3V's warning names it.
    const b = builder();
    const uno = b.add("arduino-uno-r3", { usb: false });
    const pack = b.add("aa-pack-6");
    b.wire([pack, "plus"], [uno, "vin"]);
    b.wire([pack, "minus"], [uno, "gnd1"]);
    const esp = b.add("esp32-devkitc", { usb: false });
    b.wire([esp, "3v3"], [uno, "3v3"]);
    b.wire([esp, "gnd1"], [uno, "gnd2"]);
    const found = ofRule(b.design, "too-much-current");
    expect(found).toHaveLength(1);
    expect(found[0].what).toMatch(/more than Arduino Uno R3's 3\.3V can supply\.$/);
  });

  // Fix round 1: a 3.3V rail over its own budget still takes at least its
  // 50 mA out of 5V. Its loads are named only in 3.3V's own warning; 5V's
  // warning names the rail itself.
  it("a 3.3V rail over its own budget still counts its 50 mA against 5V", () => {
    const { b, uno, five } = onVin(null);
    const esp = b.add("esp32-devkitc", { usb: false });
    b.wire([esp, "3v3"], [uno, "3v3"]);
    b.wire([esp, "gnd1"], [uno, "gnd3"]);
    const found = ofRule(b.design, "too-much-current");
    // Warnings on one rule come in part-id order, so sort by text.
    expect(
      found
        .map((w) => ({
          what: w.what,
          why: w.why,
          fix: w.fix,
          parts: w.parts,
          estimate: w.estimate,
        }))
        .sort((x, y) => x.what.localeCompare(y.what)),
    ).toEqual([
      {
        what: "ESP32 DevKitC's 3V3 can draw up to about 250 mA, more than Arduino Uno R3's 3.3V can supply.",
        why: "Arduino Uno R3's 3.3V can supply only 50 mA, and drawing more may make parts reset or damage Arduino Uno R3.",
        fix: "Power ESP32 DevKitC from its own supply that can give at least about 250 mA, and join its ground to Arduino Uno R3's GND.",
        parts: [uno, esp],
        estimate: true,
      },
      {
        what: "Test 5 V load's VCC and Arduino Uno R3's 3.3V can draw up to 160 mA together, more than Arduino Uno R3's 5V can supply.",
        why: "Arduino Uno R3's 5V can supply about 120 mA, including what its 3.3V gives out, and drawing more may make parts reset or damage Arduino Uno R3.",
        fix: "Power Test 5 V load from its own supply that can give at least 110 mA, and join its ground to Arduino Uno R3's GND.",
        parts: [uno, five],
        estimate: true,
      },
    ]);
  });
});

// A27: Arduino's power guide allows power into the 5V pin only "if no
// regulated power supply is connected through the other power inputs (USB
// port, barrel jack connector or VIN pin)".
describe("power-wrong-place: a VIN-fed board with an outside supply on its 5V (A27)", () => {
  function design(usb = false) {
    const b = builder();
    const uno = b.add("arduino-uno-r3", { usb });
    const pack = b.add("aa-pack-6");
    const buck = b.add("lm2596", { outVolts: 5 });
    b.wire([pack, "plus"], [uno, "vin"]);
    b.wire([pack, "minus"], [uno, "gnd1"]);
    b.wire([pack, "plus"], [buck, "in_plus"]);
    b.wire([pack, "minus"], [buck, "in_minus"]);
    const out = b.wire([buck, "out_plus"], [uno, "5v"]);
    b.wire([buck, "out_minus"], [uno, "gnd2"]);
    return { b, uno, buck, pack, out };
  }

  it("one warning: power the board one way only", () => {
    const { b, uno, buck, out } = design();
    const found = runChecks(b.design);
    expect(found).toEqual([
      expect.objectContaining({
        rule: "power-wrong-place",
        severity: "problem",
        what: "Arduino Uno R3's 5V gets power from LM2596 buck converter's OUT+, while Arduino Uno R3 also runs from VIN.",
        why: "Arduino Uno R3 already makes 5V from VIN; if VIN drops below 5 V, the second supply pushes current back into its regulator and can damage it.",
        fix: "Power Arduino Uno R3 one way only: take the wire off Arduino Uno R3's VIN or LM2596 buck converter's OUT+.",
        parts: [uno, buck],
        estimate: false,
      }),
    ]);
    expect(found[0].wires).toContain(out);
  });

  it("the same on a USB-powered Uno also running from VIN", () => {
    expect(
      ofRule(design(true).b.design, "power-wrong-place").map((w) => w.what),
    ).toEqual([
      "Arduino Uno R3's 5V gets power from LM2596 buck converter's OUT+, while Arduino Uno R3 also runs from VIN.",
    ]);
  });

  it("is quiet for the outside 5 V alone (VIN unwired)", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3", { usb: false });
    const pack = b.add("aa-pack-6");
    const buck = b.add("lm2596", { outVolts: 5 });
    b.wire([pack, "plus"], [buck, "in_plus"]);
    b.wire([pack, "minus"], [buck, "in_minus"]);
    b.wire([buck, "out_plus"], [uno, "5v"]);
    b.wire([buck, "out_minus"], [uno, "gnd2"]);
    expect(ofRule(b.design, "power-wrong-place")).toEqual([]);
  });
});

// An under-fed load gets one warning, not two: power-wrong-place says to move
// it, and too-much-current leaves its draw out of the rail's count.
describe("an under-fed load on the ESP32's 3V3", () => {
  const vcc = (TEST_5V_LOAD.pins as PinDef[])[0];
  // Takes 3.0-3.6 V and draws 100 mA: fed correctly, over the 80 mA USB 3V3 budget.
  const THREE_V_LOAD: PartDef = {
    ...TEST_5V_LOAD,
    id: "test-3v3-load",
    name: "Test 3.3 V load",
    pins: [
      {
        ...(TEST_5V_LOAD.pins as PinDef[])[0],
        minInVolts: { ...vcc.minInVolts!, value: 3 },
        maxInVolts: { ...vcc.maxInVolts!, value: 3.6 },
        drawMa: { ...vcc.drawMa!, value: 100 },
      },
      (TEST_5V_LOAD.pins as PinDef[])[1],
    ],
  };
  // Takes 3.5-4.2 V: under-fed on 3V3, and no voltage suits it and an SG90 both.
  const FOUR_V_LOAD: PartDef = {
    ...THREE_V_LOAD,
    id: "test-4v-load",
    name: "Test 4 V load",
    pins: [
      {
        ...(THREE_V_LOAD.pins as PinDef[])[0],
        minInVolts: { ...vcc.minInVolts!, value: 3.5 },
        maxInVolts: { ...vcc.maxInVolts!, value: 4.2 },
      },
      (THREE_V_LOAD.pins as PinDef[])[1],
    ],
  };
  beforeAll(() => setTestParts([THREE_V_LOAD, FOUR_V_LOAD]));
  afterAll(() => setTestParts(null));

  function relayOn3v3() {
    const b = builder();
    const esp = b.add("esp32-devkitc", { usb: true });
    const relay = b.add("relay-module-5v-1ch");
    b.wire([esp, "3v3"], [relay, "vcc"]);
    b.wire([esp, "gnd1"], [relay, "gnd"]);
    b.wire([esp, "gpio18"], [relay, "in"]);
    return { b, esp, relay };
  }

  it("a relay on 3V3 gets only power-wrong-place, pointing at the 5V", () => {
    const { b } = relayOn3v3();
    const found = runChecks(b.design);
    expect(found.map((w) => w.rule)).toEqual(["power-wrong-place"]);
    expect(found[0].fix).toContain("ESP32 DevKitC's 5V");
  });

  it("a correctly rated 3.3 V load over budget still warns", () => {
    const { b, esp } = relayOn3v3();
    const load = b.add(THREE_V_LOAD.id);
    b.wire([esp, "3v3"], [load, "vcc"]);
    b.wire([esp, "gnd1"], [load, "gnd"]);
    const rules = runChecks(b.design).map((w) => w.rule);
    expect(rules).toContain("too-much-current");
    expect(rules).toContain("power-wrong-place");
  });

  it("a relay and a servo on 3V3: the fix names no rail below 915 mA", () => {
    const { b, esp } = relayOn3v3();
    const servo = b.add("sg90");
    b.wire([esp, "3v3"], [servo, "vplus"]);
    b.wire([esp, "gnd1"], [servo, "gnd"]);
    const found = ofRule(b.design, "power-wrong-place");
    expect(found).toHaveLength(1);
    expect(found[0].fix).not.toContain("ESP32 DevKitC's 5V");
    expect(ofRule(b.design, "too-much-current")).toEqual([]);
  });

  /** An SG90 and a relay on the ESP32's 3V3, in the order given. */
  function servoAndRelay(servoFirst: boolean) {
    const b = builder();
    const esp = b.add("esp32-devkitc", { usb: true });
    const add = (type: string, vcc: string, gnd: string) => {
      const id = b.add(type);
      b.wire([esp, "3v3"], [id, vcc]);
      b.wire([esp, "gnd1"], [id, gnd]);
    };
    const servo = () => add("sg90", "vplus", "gnd");
    const relay = () => add("relay-module-5v-1ch", "vcc", "gnd");
    if (servoFirst) {
      servo();
      relay();
    } else {
      relay();
      servo();
    }
    return b.design;
  }

  // The SG90 takes 4.8–6 V and the relay about 4.5–5.5 V: the 4×AA pack's
  // 6 V would over-volt the relay, and 4.5 V would under-feed the SG90.
  for (const servoFirst of [true, false])
    it(`an SG90 and a relay on 3V3 (${servoFirst ? "servo" : "relay"} first): a supply that suits both`, () => {
      const d = servoAndRelay(servoFirst);
      const [w] = ofRule(d, "power-wrong-place");
      expect(w.fix).toBe("Use a supply of about 4.8–5.5 V instead.");
      const [zh] = runChecks(d, "zh").filter((x) => x.rule === "power-wrong-place");
      expect(zh.fix).toBe("改用约 4.8–5.5 V 的电源。");
    });

  it("loads with no voltage in common: no one supply is offered", () => {
    const b = builder();
    const esp = b.add("esp32-devkitc", { usb: true });
    for (const [type, vcc] of [
      ["sg90", "vplus"],
      [FOUR_V_LOAD.id, "vcc"],
    ]) {
      const id = b.add(type);
      b.wire([esp, "3v3"], [id, vcc]);
      b.wire([esp, "gnd1"], [id, "gnd"]);
    }
    const [w] = ofRule(b.design, "power-wrong-place");
    expect(w.fix).toBe(
      "No one supply suits all of these parts: give each one a supply in its own range.",
    );
    const [zh] = runChecks(b.design, "zh").filter((x) => x.rule === "power-wrong-place");
    expect(zh.fix).toBe("没有一个电源能同时适合这些元件：请给每个元件接一个电压在它自己范围内的电源。");
  });
});

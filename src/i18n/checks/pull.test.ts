// Pull-up and pull-down wording per board (rulings R94), message by message:
// the shared phrases, then rule 8's floating-input fix in each board
// language. That branch only fires on the ESP32 today (`noInternalPull`), so
// its other wordings are covered here rather than through runChecks.

import { describe, expect, it } from "vitest";
import { PART_TEXT_NAMES, strayEnglish } from "../testing";
import { checkModule, type Cases } from "./messageTests";
import { pinCapabilityMessages } from "./pinCapability";
import { pullMessages, type PullAdvice } from "./pull";

const ESP: PullAdvice = { up: "INPUT_PULLUP", down: "INPUT_PULLDOWN", rail: "3V3", downMax: null };
const UNO: PullAdvice = { up: "INPUT_PULLUP", down: null, rail: "5V", downMax: null };
const PICO: PullAdvice = { up: "Pin.PULL_UP", down: null, rail: "3V3(OUT)（36 脚）", downMax: 8.2 };
const PI5: PullAdvice = { up: "gpiozero", down: "gpiozero", rail: "3V3（1 脚）", downMax: null };
const RDK: PullAdvice = { up: null, down: null, rail: "3V3（1 脚）", downMax: null };
const RDK18: PullAdvice = { up: null, down: null, rail: "1.8 V", downMax: null };

const cases: Cases<typeof pullMessages.zh> = {
  setUp: [
    { args: ["D2", UNO], absent: ["5V"] },
    { args: ["GP15（20 脚）", PICO], absent: ["3V3(OUT)（36 脚）", 8.2] },
    { args: ["GPIO17（11 脚）", PI5], absent: ["3V3（1 脚）"] },
    ["GPIO17（11 脚）", RDK],
    ["GPIO17（11 脚）", RDK18],
  ],
  useUp: [["INPUT_PULLUP"], ["Pin.PULL_UP"], { args: ["gpiozero"] }],
  useDown: [["INPUT_PULLDOWN"], { args: ["gpiozero"] }],
  downResistor: [["D2", null], ["GP15（20 脚）", 8.2]],
  rail: [{ args: ["3V3"], same: true }, [null]],
};
checkModule("pull", pullMessages.en, pullMessages.zh, cases);

describe("the pull phrases", () => {
  const en = pullMessages.en;
  const zh = pullMessages.zh;
  it("name each board's own way to turn on a pull-up", () => {
    expect(en.setUp("D2", UNO)).toBe("set D2 to INPUT_PULLUP");
    expect(en.setUp("GP15 (pin 20)", PICO)).toBe("set GP15 (pin 20) to Pin.PULL_UP");
    expect(en.setUp("GPIO17 (pin 11)", PI5)).toBe(
      "read GPIO17 (pin 11) with gpiozero's Button, which turns on its pull-up by default",
    );
    expect(en.setUp("GPIO17 (pin 11)", RDK)).toBe(
      "add a 10 kΩ pull-up resistor from GPIO17 (pin 11) to 3V3（1 脚）",
    );
    expect(en.setUp("GPIO17 (pin 11)", { ...RDK, rail: null })).toBe(
      "add a 10 kΩ pull-up resistor from GPIO17 (pin 11) to the supply at its logic level",
    );
    expect(zh.setUp("D2", UNO)).toBe("在代码里把 D2 设为 INPUT_PULLUP");
    expect(zh.setUp("GPIO17（11 脚）", RDK18)).toBe("在 GPIO17（11 脚）和 1.8 V 之间加一个 10 kΩ 上拉电阻");
  });
  it("a pull-down resistor is 10 kΩ, or at most the figure a source gives", () => {
    expect(en.downResistor("D2", null)).toBe("add a 10 kΩ resistor from D2 to GND");
    expect(en.downResistor("GP15 (pin 20)", 8.2)).toBe(
      "add a resistor of 8.2 kΩ or less from GP15 (pin 20) to GND",
    );
    expect(zh.downResistor("GP15（20 脚）", 8.2)).toBe("在 GP15（20 脚）和 GND 之间加一个不大于 8.2 kΩ 的电阻");
  });
});

describe("rule 8's floating-input fix in each board language", () => {
  const LIST = ["IO4", "IO13"];
  const fix = (lang: "en" | "zh", toGround: boolean, a: PullAdvice, label = "IO34") =>
    pinCapabilityMessages[lang].floatFix(toGround, label, LIST, true, a);

  it("Arduino (ESP32): today's words", () => {
    expect(fix("en", true, ESP)).toBe(
      "Move the wire to a pin with a pull-up (such as IO4 or IO13) and use INPUT_PULLUP, or add a 10 kΩ resistor from IO34 to 3V3.",
    );
    expect(fix("en", false, ESP)).toBe(
      "Move the wire to a pin with a pull-down (such as IO4 or IO13) and use INPUT_PULLDOWN, or add a 10 kΩ resistor from IO34 to GND.",
    );
    expect(fix("zh", true, ESP)).toBe(
      "把这条导线改接到带上拉的引脚（例如 IO4 或 IO13），并使用 INPUT_PULLUP；或者在 IO34 和 3V3 之间加一个 10 kΩ 电阻。",
    );
    expect(fix("zh", false, ESP)).toBe(
      "把这条导线改接到带下拉的引脚（例如 IO4 或 IO13），并使用 INPUT_PULLDOWN；或者在 IO34 和 GND 之间加一个 10 kΩ 电阻。",
    );
  });
  it("MicroPython: Pin.PULL_UP, and never a pull-down (E9): a resistor of 8.2 kΩ or less", () => {
    expect(fix("en", true, PICO, "GP15 (pin 20)")).toBe(
      "Move the wire to a pin with a pull-up (such as IO4 or IO13) and use Pin.PULL_UP, or add a 10 kΩ resistor from GP15 (pin 20) to 3V3(OUT)（36 脚）.",
    );
    expect(fix("en", false, PICO, "GP15 (pin 20)")).toBe(
      "Add a resistor of 8.2 kΩ or less from GP15 (pin 20) to GND.",
    );
    expect(fix("zh", false, PICO, "GP15（20 脚）")).toBe(
      "在 GP15（20 脚）和 GND 之间加一个不大于 8.2 kΩ 的电阻。",
    );
    for (const lang of ["en", "zh"] as const)
      for (const g of [true, false]) expect(fix(lang, g, PICO)).not.toMatch(/PULL_?DOWN|下拉/);
  });
  it("gpiozero: the Button's pull-up, or pull_up=False for its pull-down", () => {
    expect(fix("en", true, PI5)).toBe(
      "Move the wire to a pin with a pull-up (such as IO4 or IO13) and use gpiozero's Button, or add a 10 kΩ resistor from IO34 to 3V3（1 脚）.",
    );
    expect(fix("en", false, PI5)).toBe(
      "Move the wire to a pin with a pull-down (such as IO4 or IO13) and use gpiozero's Button with pull_up=False, or add a 10 kΩ resistor from IO34 to GND.",
    );
    expect(fix("zh", false, PI5)).toContain("gpiozero 的 Button");
    expect(fix("zh", false, PI5)).toContain("pull_up=False");
  });
  it("Hobot (RDK): no internal pull named, a resistor to the pin's level rail or to GND", () => {
    expect(fix("en", true, RDK18, "GPIO17 (pin 11)")).toBe(
      "Add a 10 kΩ pull-up resistor from GPIO17 (pin 11) to 1.8 V.",
    );
    expect(fix("en", false, RDK, "GPIO17 (pin 11)")).toBe(
      "Add a 10 kΩ resistor from GPIO17 (pin 11) to GND.",
    );
    expect(fix("zh", true, RDK18, "GPIO17（11 脚）")).toBe(
      "在 GPIO17（11 脚）和 1.8 V 之间加一个 10 kΩ 上拉电阻。",
    );
    for (const lang of ["en", "zh"] as const)
      for (const g of [true, false])
        expect(fix(lang, g, RDK)).not.toMatch(/INPUT_PULL|PULL_|Button|移到|改接到带/);
  });
  it("Chinese: no stray English, every field within 160 characters", () => {
    for (const a of [ESP, UNO, PICO, PI5, RDK, RDK18])
      for (const g of [true, false]) {
        const z = fix("zh", g, a, "GPIO17（11 脚）");
        expect(strayEnglish(z, PART_TEXT_NAMES), z).toEqual([]);
        for (const lang of ["en", "zh"] as const)
          expect(fix(lang, g, a, "GPIO17 (pin 11)").length).toBeLessThanOrEqual(160);
      }
  });
});

describe("the no-pull-down note in each board language", () => {
  const m = pinCapabilityMessages;
  it("Uno: today's words", () => {
    expect(m.en.noPullDownFix("5V", "D2", UNO, true, true)).toBe(
      "Wire the button to GND instead of 5V and set D2 to INPUT_PULLUP, or add a 10 kΩ resistor from D2 to GND.",
    );
    expect(m.en.noPullDownWhy("Arduino Uno R3", "5V", "D2", true, false)).toBe(
      "Arduino Uno R3's pins have a pull-up but no pull-down, so with the button to 5V, D2 reads random values until it's pressed.",
    );
  });
  it("Pico 2: Pin.PULL_UP and a resistor of 8.2 kΩ or less, never PULL_DOWN", () => {
    for (const lang of ["en", "zh"] as const)
      for (const button of [true, false]) {
        const f = m[lang].noPullDownFix("3V3(OUT) (pin 36)", "GP15 (pin 20)", PICO, button, true);
        expect(f).toContain("Pin.PULL_UP");
        expect(f).toContain("8.2 kΩ");
        expect(f).not.toMatch(/PULL_DOWN|10 kΩ/);
        const w = m[lang].noPullDownWhy("Raspberry Pi Pico 2", "3V3(OUT) (pin 36)", "GP15 (pin 20)", button, true);
        expect(w).not.toMatch(/no pull-down|没有下拉/);
        expect(w.length).toBeLessThanOrEqual(160);
      }
  });
});

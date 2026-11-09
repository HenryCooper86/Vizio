// Pull-up and pull-down advice worded for each board (rulings R94): the
// board's facts (pullAdvice), rule 12's fix on one design per board family,
// and the English that must not change for the Uno, Nano, ESP32 and ESP32-S3.

import { describe, expect, it } from "vitest";
import type { Design } from "../design/types";
import { CATALOG } from "../parts/catalog";
import { defaultSettings, resolvePins } from "../parts/types";
import { boardLanguage } from "../export/pinSetupModel";
import { runChecks } from "./index";
import { analyzePower, buildNets, pinKey } from "./nets";
import { pullAdvice } from "./pullPhrase";
import { builder } from "./testing";
import type { RuleContext } from "./types";
import { strayEnglish, PART_TEXT_NAMES } from "../i18n/testing";

function contextOf(design: Design, lang: "en" | "zh" = "en"): RuleContext {
  const nets = buildNets(design);
  return { design, nets, power: analyzePower(design, nets), lang };
}

/** The advice for one board pin, wired to a button so it is on a net. */
function adviceFor(type: string, pin: string, settings: Record<string, string> = {}, lang: "en" | "zh" = "en") {
  const b = builder();
  const board = b.add(type, settings);
  const btn = b.add("push-button-6mm");
  b.wire([board, pin], [btn, "p1"]);
  const ctx = contextOf(b.design, lang);
  const key = pinKey({ part: board, pin });
  const io = ctx.nets.flatMap((n) => n.pins).find((p) => pinKey(p.ref) === key)!;
  return pullAdvice(ctx, io);
}

describe("pullAdvice: the board's pull facts", () => {
  it("Uno: INPUT_PULLUP, no pull-down, rail 5V, 10 kΩ", () => {
    expect(adviceFor("arduino-uno-r3", "d2")).toEqual({
      up: "INPUT_PULLUP",
      down: null,
      rail: "5V",
      downMax: null,
    });
  });
  it("ESP32: INPUT_PULLUP and INPUT_PULLDOWN, rail 3V3", () => {
    expect(adviceFor("esp32-devkitc", "gpio34")).toEqual({
      up: "INPUT_PULLUP",
      down: "INPUT_PULLDOWN",
      rail: "3V3",
      downMax: null,
    });
  });
  it("Pico 2: Pin.PULL_UP, never a pull-down, a pull-down resistor of 8.2 kΩ or less (E9)", () => {
    expect(adviceFor("pi-pico-2", "pin20")).toEqual({
      up: "Pin.PULL_UP",
      down: null,
      rail: "3V3(OUT) (pin 36)",
      downMax: 8.2,
    });
  });
  it("Pi 5: gpiozero both ways, rail 3V3 (pin 1)", () => {
    expect(adviceFor("raspberry-pi-5", "pin11")).toEqual({
      up: "gpiozero",
      down: "gpiozero",
      rail: "3V3 (pin 1)",
      downMax: null,
    });
  });
  it("RDK X5: no internal pull named, a resistor to 3V3 (pin 1)", () => {
    expect(adviceFor("rdk-x5", "pin11")).toEqual({
      up: null,
      down: null,
      rail: "3V3 (pin 1)",
      downMax: null,
    });
  });
  it("RDK X3 Module at 1.8 V io: the rail is 1.8 V, never 3V3", () => {
    expect(adviceFor("rdk-x3-module", "pin11", { io: "1.8" }).rail).toBe("1.8 V");
    expect(adviceFor("rdk-x3-module", "pin11").rail).toBe("3V3 (pin 1)");
  });
  it("RDK S100: a pin on the MCU header takes that header's 3V3", () => {
    expect(adviceFor("rdk-s100", "mcu9").rail).toBe("3V3 (MCU 1)");
    expect(adviceFor("rdk-s100", "pin11").rail).toBe("3V3 (pin 1)");
  });
  it("the rail is the pin label as the language shows it", () => {
    expect(adviceFor("raspberry-pi-5", "pin11", {}, "zh").rail).not.toBe("3V3 (pin 1)");
  });
  it("never offers a pull-down mode on micropython or hobot, and names no internal pull-up on hobot", () => {
    for (const def of CATALOG) {
      const language = boardLanguage(def.id);
      if (!language) continue;
      for (const pin of resolvePins(def, defaultSettings(def))) {
        if (pin.kind !== "io") continue;
        const a = adviceFor(def.id, pin.id);
        if (language === "micropython" || language === "hobot")
          expect(a.down, `${def.id} ${pin.id}`).toBeNull();
        if (language === "hobot") expect(a.up, `${def.id} ${pin.id}`).toBeNull();
        expect(a.rail, `${def.id} ${pin.id}`).toBeTruthy();
      }
    }
  });
});

/** A board with a button: its pin and GND on legs 1 and 2, `supply` on leg 3 (rule 12). */
function shortOn(type: string, io: string, gnd: string, supply: string, settings: Record<string, string> = {}) {
  const b = builder();
  const board = b.add(type, settings);
  const btn = b.add("push-button-6mm");
  b.wire([board, io], [btn, "p1"]);
  b.wire([board, gnd], [btn, "p2"]);
  b.wire([board, supply], [btn, "p3"]);
  return b.design;
}
const fixOf = (d: Design, lang: "en" | "zh" = "en") => {
  const ws = runChecks(d, lang).filter((w) => w.rule === "switch-short");
  expect(ws).toHaveLength(1);
  return ws[0].fix;
};

describe("switch-short's pull-up fix follows the board", () => {
  it("Uno: today's text, byte for byte", () => {
    const d = shortOn("arduino-uno-r3", "d2", "gnd1", "5v");
    expect(fixOf(d)).toBe(
      "Take GND off leg 2, and wire leg 3 to GND instead of 5V. Then set D2 to INPUT_PULLUP.",
    );
    expect(fixOf(d, "zh")).toBe(
      "把 GND 从引脚 2 上取下，并把引脚 3 改接到 GND（地），不要接 5V。然后在代码里把 D2 设为 INPUT_PULLUP。",
    );
  });
  it("Pico 2: Pin.PULL_UP", () => {
    const d = shortOn("pi-pico-2", "pin20", "pin18", "pin36");
    expect(fixOf(d)).toBe(
      "Take GND off leg 2, and wire leg 3 to GND instead of 3V3(OUT) (pin 36). Then set GP15 (pin 20) to Pin.PULL_UP.",
    );
    const zh = fixOf(d, "zh");
    expect(zh).toContain("设为 Pin.PULL_UP");
    expect(zh).not.toMatch(/INPUT_PULLUP|PULL_DOWN/);
  });
  it("Pi 5: gpiozero's Button", () => {
    const d = shortOn("raspberry-pi-5", "pin11", "pin9", "pin1");
    expect(fixOf(d)).toBe(
      "Take GND off leg 2, and wire leg 3 to GND instead of 3V3 (pin 1). Then read GPIO17 (pin 11) with gpiozero's Button, which turns on its pull-up by default.",
    );
    const zh = fixOf(d, "zh");
    expect(zh).toContain("gpiozero 的 Button");
    expect(zh).toContain("上拉");
    expect(zh).not.toContain("INPUT_PULLUP");
  });
  it("RDK X5: a 10 kΩ pull-up resistor to the pin's level rail, no INPUT_PULLUP", () => {
    const d = shortOn("rdk-x5", "pin11", "pin9", "pin1");
    expect(fixOf(d)).toBe(
      "Take GND off leg 2, and wire leg 3 to GND instead of 3V3 (pin 1). Then add a 10 kΩ pull-up resistor from GPIO17 (pin 11) to 3V3 (pin 1).",
    );
    const zh = fixOf(d, "zh");
    expect(zh).toContain("10 kΩ 上拉电阻");
    expect(zh).not.toMatch(/INPUT_PULLUP|PULL_UP/);
  });
  it("RDK X3 Module at 1.8 V io: the resistor goes to 1.8 V, never 3V3", () => {
    const d = shortOn("rdk-x3-module", "pin11", "pin9", "pin2", { io: "1.8" });
    expect(fixOf(d)).toBe(
      "Take GND off leg 2, and wire leg 3 to GND instead of 5V (pin 2). Then add a 10 kΩ pull-up resistor from GPIO17 (pin 11) to 1.8 V.",
    );
    const zh = fixOf(d, "zh");
    expect(zh).toContain("1.8 V");
    expect(zh).not.toMatch(/3V3|INPUT_PULLUP/);
  });
  it("Chinese: no stray English on any board", () => {
    for (const d of [
      shortOn("pi-pico-2", "pin20", "pin18", "pin36"),
      shortOn("raspberry-pi-5", "pin11", "pin9", "pin1"),
      shortOn("rdk-x5", "pin11", "pin9", "pin1"),
      shortOn("rdk-x3-module", "pin11", "pin9", "pin2", { io: "1.8" }),
    ]) {
      const fix = fixOf(d, "zh");
      expect(strayEnglish(fix, PART_TEXT_NAMES), fix).toEqual([]);
    }
  });
  it("every board pin's fix stays within 160 characters", () => {
    let checked = 0;
    for (const def of CATALOG) {
      if (!boardLanguage(def.id)) continue;
      const pins = resolvePins(def, defaultSettings(def));
      const gnd = pins.find((p) => p.kind === "ground")!;
      const rails = pins.filter((p) => !p.port && (p.kind === "power-out" || p.kind === "power-rail"));
      for (const io of pins.filter((p) => p.kind === "io"))
        for (const rail of rails)
          for (const lang of ["en", "zh"] as const) {
            const d = shortOn(def.id, io.id, gnd.id, rail.id);
            for (const w of runChecks(d, lang).filter((x) => x.rule === "switch-short")) {
              checked++;
              expect(w.fix.length, `${def.id} ${io.id} ${rail.id} ${lang}: ${w.fix}`).toBeLessThanOrEqual(160);
            }
          }
    }
    expect(checked).toBeGreaterThan(500);
  });
});

describe("English for the Uno, Nano, ESP32 and ESP32-S3 stays as it was", () => {
  /** A board and a button (or relay): [board pin, switch pin] wires. */
  function wired(type: string, sw: string, ...wires: [string, string][]) {
    const b = builder();
    const board = b.add(type);
    const s = b.add(sw);
    for (const [e, p] of wires) b.wire([board, e], [s, p]);
    return runChecks(b.design).filter((w) => w.rule === "switch-short" || w.rule === "pin-capability");
  }
  const BTN = "push-button-6mm";
  const RELAY = "relay-module-5v-1ch";

  it("switch-short on each board", () => {
    expect(wired("arduino-nano", BTN, ["d4", "p1"], ["gnd1", "p2"], ["5v", "p3"])[0].fix).toBe(
      "Take GND off leg 2, and wire leg 3 to GND instead of +5V. Then set D4 to INPUT_PULLUP.",
    );
    expect(wired("esp32-devkitc", BTN, ["gpio4", "p1"], ["gnd1", "p2"], ["3v3", "p3"])[0].fix).toBe(
      "Take GND off leg 2, and wire leg 3 to GND instead of 3V3. Then set IO4 to INPUT_PULLUP.",
    );
    expect(wired("esp32-devkitc", BTN, ["gpio34", "p1"], ["gnd1", "p2"], ["3v3", "p3"])[0].fix).toBe(
      "Take GND off leg 2, and wire leg 3 to GND instead of 3V3. Then move the wire from IO34 to IO4 and set IO4 to INPUT_PULLUP.",
    );
    expect(wired("esp32-s3-devkitc-1", BTN, ["gpio4", "p1"], ["gnd1", "p2"], ["3v3_1", "p3"])[0].fix).toBe(
      "Take GND off leg 2, and wire leg 3 to GND instead of 3V3. Then set GPIO4 to INPUT_PULLUP.",
    );
  });

  it("the ESP32's floating input, both ways", () => {
    const [up] = wired("esp32-devkitc", BTN, ["gpio34", "p1"], ["gnd1", "p3"]);
    expect([up.what, up.why, up.fix]).toEqual([
      "ESP32 DevKitC's IO34 reads Push button (6x6 mm) with nothing to hold its level.",
      "IO34 has no internal pull-up or pull-down, so while the button isn't pressed it reads random values.",
      "Move the wire to a pin with a pull-up (such as IO4, IO13, IO14, IO16, IO17 or IO18) and use INPUT_PULLUP, or add a 10 kΩ resistor from IO34 to 3V3.",
    ]);
    const [down] = wired("esp32-devkitc", BTN, ["gpio34", "p1"], ["3v3", "p3"]);
    expect(down.fix).toBe(
      "Move the wire to a pin with a pull-down (such as IO4, IO13, IO14, IO16, IO17 or IO18) and use INPUT_PULLDOWN, or add a 10 kΩ resistor from IO34 to GND.",
    );
  });

  it("the no-pull-down note on the Uno and Nano", () => {
    const [uno] = wired("arduino-uno-r3", BTN, ["a0", "p1"], ["5v", "p3"]);
    expect([uno.what, uno.why, uno.fix]).toEqual([
      "Arduino Uno R3's A0 floats while the button is up.",
      "Arduino Uno R3's pins have a pull-up but no pull-down, so with the button to 5V, A0 reads random values until it's pressed.",
      "Wire the button to GND instead of 5V and set A0 to INPUT_PULLUP, or add a 10 kΩ resistor from A0 to GND.",
    ]);
    const [nano] = wired("arduino-nano", RELAY, ["a0", "com"], ["5v", "no"]);
    expect([nano.what, nano.why, nano.fix]).toEqual([
      "Arduino Nano's A0 floats while the switch is open.",
      "Arduino Nano's pins have a pull-up but no pull-down, so with the switch to +5V, A0 reads random values until it's closed.",
      "Wire the switch to GND instead of +5V and set A0 to INPUT_PULLUP, or add a 10 kΩ resistor from A0 to GND.",
    ]);
  });
});

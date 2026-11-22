// Rule 12 (a switch that would short a supply) in Chinese: every message
// directly, then the rule's fixtures end to end.

import { afterEach, describe, expect, it } from "vitest";
import type { RuleId } from "../../checks/types";
import { setTestParts } from "../../parts/catalog";
import { RULE_FIXTURES } from "./fixtures";
import { checkFixture, checkModule, type Cases } from "./messageTests";
import { pinLabelText } from "../partText";
import type { PullAdvice } from "./pull";
import { switchShortMessages } from "./switchShort";

const BTN = "Push button (6x6 mm)";
const RELAY = "5 V relay module (1 channel)";
const LIMIT = "Limit switch (micro switch)";
const FIVE = "Arduino Uno R3 的 5V";
const THREE = "Arduino Uno R3 的 3.3V";
const L = (label: string) => pinLabelText("zh", label);
/** Pull advice as rule 12 passes it in (src/checks/pullPhrase.ts). */
const UNO_PULL: PullAdvice = { up: "INPUT_PULLUP", down: null, rail: "5V", downMax: null };
const ESP_PULL: PullAdvice = { up: "INPUT_PULLUP", down: "INPUT_PULLDOWN", rail: "3V3", downMax: null };
const PICO_PULL: PullAdvice = { up: "Pin.PULL_UP", down: null, rail: L("3V3(OUT) (pin 36)"), downMax: 8.2 };
const PI5_PULL: PullAdvice = { up: "gpiozero", down: "gpiozero", rail: L("3V3 (pin 1)"), downMax: null };
const RDK_PULL: PullAdvice = { up: null, down: null, rail: L("3V3 (pin 1)"), downMax: null };

const casesZh: Cases<typeof switchShortMessages.zh> = {
  pressed: [[BTN, FIVE], [BTN, FIVE, THREE]],
  on: [[RELAY, "COM", "NO", FIVE], [RELAY, "COM", "NO", FIVE, THREE]],
  off: [[RELAY, "COM", "NC", FIVE], [RELAY, "COM", "NC", FIVE, THREE]],
  released: [[LIMIT, "COM", "NC", FIVE], [LIMIT, "COM", "NC", FIVE, THREE]],
  shortWhy: "text",
  tiedWhy: "text",
  pullupFix: [
    { args: ["2", "3", "5V", "D2", UNO_PULL], absent: ["5V"] },
    { args: ["3", "1", "3V3", "IO34", ESP_PULL, "IO4"], absent: ["INPUT_PULLDOWN"] },
    { args: ["2", "3", L("3V3(OUT) (pin 36)"), L("GP15 (pin 20)"), PICO_PULL], absent: [8.2] },
    { args: ["2", "3", L("3V3 (pin 1)"), L("GPIO17 (pin 11)"), PI5_PULL] },
    { args: ["2", "3", L("5V (pin 2)"), L("GPIO17 (pin 11)"), { ...RDK_PULL, rail: "1.8 V" }] },
  ],
  buttonFix: [["5V"], ["5V", "3.3V"]],
  relayFix: [["COM", "NO", "NO"], ["COM", "NC"]],
  switchFix: [["5V"], ["5V", "3.3V"]],
};
checkModule("switch-short", switchShortMessages.en, switchShortMessages.zh, casesZh, [BTN, RELAY, LIMIT, "Arduino Uno R3"]);

describe("switch-short in Chinese", () => {
  afterEach(() => setTestParts(null));

  it("uses the glossary's words for pressing and the relay's contacts", () => {
    const z = switchShortMessages.zh;
    expect(z.pressed(BTN, FIVE)).toContain("按下");
    expect(z.on(RELAY, "COM", "NO", FIVE)).toContain("公共端 COM");
    expect(z.on(RELAY, "COM", "NO", FIVE)).toContain("常开端 NO");
    expect(z.off(RELAY, "COM", "NC", FIVE)).toContain("常闭端 NC");
  });

  const fixtures = RULE_FIXTURES.filter((x) => x.rule === "switch-short");
  it("has a fixture for each branch", () => {
    expect(fixtures.length).toBe(7);
  });
  for (const f of fixtures)
    it(`${f.name}: the same warning in Chinese, end to end`, () => {
      const rules: RuleId[] = ["switch-short"];
      checkFixture(f, rules);
    });
});

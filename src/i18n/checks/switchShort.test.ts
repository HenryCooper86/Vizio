// Rule 12 (a switch that would short a supply) in Chinese: every message
// directly, then the rule's fixtures end to end.

import { afterEach, describe, expect, it } from "vitest";
import type { RuleId } from "../../checks/types";
import { setTestParts } from "../../parts/catalog";
import { RULE_FIXTURES } from "./fixtures";
import { checkFixture, checkModule, type Cases } from "./messageTests";
import { switchShortMessages } from "./switchShort";

const BTN = "Push button (6x6 mm)";
const RELAY = "5 V relay module (1 channel)";
const FIVE = "Arduino Uno R3 的 5V";
const THREE = "Arduino Uno R3 的 3.3V";

const casesZh: Cases<typeof switchShortMessages.zh> = {
  pressed: [[BTN, FIVE], [BTN, FIVE, THREE]],
  on: [[RELAY, "COM", "NO", FIVE], [RELAY, "COM", "NO", FIVE, THREE]],
  off: [[RELAY, "COM", "NC", FIVE], [RELAY, "COM", "NC", FIVE, THREE]],
  shortWhy: "text",
  tiedWhy: "text",
  pullupFix: [["2", "3", "5V", "D2"], ["3", "1", "3V3", "IO34", "IO4"]],
  buttonFix: [["5V"], ["5V", "3.3V"]],
  relayFix: [["COM", "NO", "NO"], ["COM", "NC"]],
};
checkModule("switch-short", switchShortMessages.en, switchShortMessages.zh, casesZh, [BTN, RELAY, "Arduino Uno R3"]);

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
    expect(fixtures.length).toBe(5);
  });
  for (const f of fixtures)
    it(`${f.name}: the same warning in Chinese, end to end`, () => {
      const rules: RuleId[] = ["switch-short"];
      checkFixture(f, rules);
    });
});

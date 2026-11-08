// Rule 11 (a switch wired only on one side) in Chinese: every message
// directly, then the rule fixture end to end.

import { afterEach, describe, expect, it } from "vitest";
import type { RuleId } from "../../checks/types";
import { setTestParts } from "../../parts/catalog";
import { RULE_FIXTURES } from "./fixtures";
import { checkFixture, checkModule, type Cases } from "./messageTests";
import { switchSameSideMessages } from "./switchSameSide";

const BTN = "Push button (6x6 mm)";

const casesZh: Cases<typeof switchSameSideMessages.zh> = {
  what: [[BTN, ["1", "2"]], [BTN, ["1", "2", "3"]]],
  why: "text",
  fix: [[["3", "4"]], [[]]],
};
checkModule("switch-same-side", switchSameSideMessages.en, switchSameSideMessages.zh, casesZh, [BTN]);

describe("switch-same-side in Chinese", () => {
  afterEach(() => setTestParts(null));

  it("names the part and the legs, and the other side", () => {
    const z = switchSameSideMessages.zh;
    expect(z.what(BTN, ["1", "2"])).toContain("Push button (6x6 mm) 上的两条导线");
    expect(z.fix(["3", "4"])).toContain("3 或 4");
  });

  it("the fixture is the same warning in Chinese, end to end", () => {
    const f = RULE_FIXTURES.find((x) => x.rule === "switch-same-side")!;
    const rules: RuleId[] = ["switch-same-side"];
    checkFixture(f, rules);
  });
});

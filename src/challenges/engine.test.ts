import { describe, expect, it } from "vitest";
import { runChecks } from "../checks";
import { deletePart } from "../design/commands";
import { CHALLENGES } from "./defs";
import { hintWarning, judge, missingTypes } from "./engine";

describe("judging a challenge", () => {
  for (const c of CHALLENGES) {
    it(`${c.id}: wrong while faulty, solved once fixed`, () => {
      const d = c.build("en");
      const types = d.parts.map((p) => p.type);
      expect(judge(types, d, runChecks(d)).kind).toBe("wrong");
      const fixed = c.fix(d);
      expect(judge(types, fixed, runChecks(fixed))).toEqual({ kind: "solved" });
    });
  }

  it("deleting the robot is not a fix: a part gone is named, with repeats counted", () => {
    const c = CHALLENGES.find((x) => x.id === "double-echo")!;
    const d = c.build("en");
    const types = d.parts.map((p) => p.type);
    // Remove one of the two sensors: the checks may be quiet or not, the robot is incomplete either way.
    const fixed = c.fix(d);
    const sensors = fixed.parts.filter((p) => p.type === "hc-sr04");
    const less = deletePart(fixed, sensors[1].id);
    expect(missingTypes(types, less)).toEqual(["hc-sr04"]);
    const v = judge(types, less, runChecks(less));
    expect(v.kind === "missing" ? v.types : v.kind).toEqual(["hc-sr04"]);
  });

  it("an extra part is no harm", () => {
    const c = CHALLENGES[0];
    const d = c.fix(c.build("en"));
    const types = d.parts.map((p) => p.type);
    expect(missingTypes(types, d)).toEqual([]);
  });

  it("the second hint's warning is the challenge's own check, else the first there is, else none", () => {
    const c = CHALLENGES.find((x) => x.id === "bump-button")!;
    const w = runChecks(c.build("en"));
    expect(hintWarning(w, c.rule)?.rule).toBe(c.rule);
    expect(hintWarning(w, "plug-fit")).toBe(w[0]);
    expect(hintWarning([], c.rule)).toBeNull();
  });
});

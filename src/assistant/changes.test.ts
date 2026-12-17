// A proposal (R154, R213): the changes read from the two designs, the
// warnings before and after, what the draft touched and deletes, what a Fix
// did to its targets, and when a draft must be previewed.

import { afterEach, describe, expect, it } from "vitest";
import { runChecks } from "../checks";
import { addPart, addWire } from "../design/commands";
import { newDesign } from "../design/schema";
import type { Design } from "../design/types";
import { strayEnglish } from "../i18n/testing";
import { resetCustomParts } from "../parts/customRegistry";
import { checkCounts, describeChanges, fixOutcome, makeProposal, mustPreview, removedOf, touchedOf } from "./changes";
import { applyOps } from "./ops";

afterEach(() => resetCustomParts());

function bench() {
  const uno = addPart(newDesign("Bench"), "arduino-uno-r3", { x: 0, y: 0 });
  const sonar = addPart(uno.design, "hc-sr04", { x: 400, y: 0 });
  return { d: sonar.design, uno: uno.partId!, sonar: sonar.partId! };
}

const ops = (d: Design, list: unknown[]) => {
  const r = applyOps(d, list);
  if (!r.ok) throw new Error(r.errors.join("\n"));
  return r.design;
};
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

describe("describeChanges", () => {
  it("lists the changes from the two designs themselves", () => {
    const { d } = bench();
    const after = ops(d, [
      { op: "add_part", type: "sg90", ref: "s", name: "Pan servo" },
      { op: "connect", from: { part: "s", pin: "signal" }, to: { part: "Arduino Uno R3", pin: "D9" } },
      { op: "rename_part", part: "HC-SR04 ultrasonic sensor", name: "Eyes" },
      { op: "set_note", part: "Eyes", note: "front" },
      { op: "set_color", part: "Eyes", color: "teal" },
    ]);
    expect(describeChanges(d, after, "en")).toEqual(
      ["Add Pan servo", "Rename HC-SR04 ultrasonic sensor to Eyes", "Write a note on Eyes", "Make Eyes teal", "Wire Pan servo · Signal to Arduino Uno R3 · D9"].map((line) =>
        expect.stringMatching(new RegExp(`^${escape(line).replace("Signal", ".+")}$`)),
      ),
    );
    expect(strayEnglish(describeChanges(d, after, "zh").join(" "), ["Pan servo", "Eyes", "Arduino Uno R3", "HC-SR04 ultrasonic sensor", "Signal", "D9"])).toEqual([]);
  });

  it("says a replaced part once, a cleared colour, and an own part the assistant made", () => {
    const { d, uno } = bench();
    const coloured = ops(d, [{ op: "set_color", part: uno, color: "red" }]);
    const after = ops(coloured, [
      { op: "replace_part", part: uno, type: "arduino-nano" },
      { op: "set_color", part: uno, color: "" },
      { op: "make_part", spec: { name: "Probe", category: "Sensors", pins: [{ label: "GND", kind: "ground" }] } },
    ]);
    expect(describeChanges(coloured, after, "en")).toEqual(["Make your own part Probe", "Add Probe", "Replace Arduino Uno R3 with Arduino Nano", "Give Arduino Nano its usual colour"]);
    expect(strayEnglish(describeChanges(coloured, after, "zh").join(" "), ["Probe", "Arduino Uno R3", "Arduino Nano"])).toEqual([]);
  });
});

describe("touched and removed", () => {
  it("touched: new and changed parts, new wires and cables, and wires moved by a replace", () => {
    const { d, uno, sonar } = bench();
    const wired = addWire(d, { part: sonar, pin: "gnd" }, { part: uno, pin: "gnd3" }).design;
    const after = ops(wired, [{ op: "add_part", type: "sg90", ref: "s" }, { op: "connect", from: { part: "s", pin: "signal" }, to: { part: uno, pin: "D9" } }, { op: "replace_part", part: uno, type: "arduino-nano" }]);
    const t = touchedOf(wired, after);
    const servo = after.parts.find((p) => p.type === "sg90")!.id;
    expect(t.parts.sort()).toEqual([uno, servo].sort());
    expect(t.wires).toContain(wired.wires[0]!.id); // gnd3 → GND by label: same wire, another pin
    expect(t.wires).toHaveLength(2);
    expect(touchedOf(d, d)).toEqual({ parts: [], wires: [] });
  });

  it("removed: parts by name, then wires between parts that stay, in the maker's words", () => {
    const { d, uno, sonar } = bench();
    let wired = addWire(d, { part: sonar, pin: "vcc" }, { part: uno, pin: "ioref" }).design;
    const servo = addPart(wired, "sg90", { x: 0, y: 400 });
    wired = addWire(servo.design, { part: servo.partId!, pin: "signal" }, { part: uno, pin: "d9" }).design;
    const after = ops(wired, [{ op: "remove_part", part: servo.partId! }, { op: "replace_part", part: uno, type: "arduino-nano" }]);
    expect(removedOf(wired, after, "en")).toEqual(["SG90 micro servo", "the wire from HC-SR04 ultrasonic sensor · VCC to Arduino Uno R3 · IOREF"]);
    expect(strayEnglish(removedOf(wired, after, "zh").join(" "), ["SG90 micro servo", "HC-SR04 ultrasonic sensor", "VCC", "Arduino Uno R3", "IOREF"])).toEqual([]);
  });
});

describe("fixOutcome", () => {
  it("fixed, still reported, cleared only by deleting, and what the draft introduced", () => {
    const { d, uno, sonar } = bench();
    const before = runChecks(d, "en");
    const target = before.find((w) => w.parts.includes(sonar))!;
    expect(target).toBeDefined();

    // Wired up properly: fixed.
    let fixed = d;
    for (const [a, b] of [["vcc", "5v"], ["gnd", "gnd1"], ["trig", "d9"], ["echo", "d8"]] as const) fixed = addWire(fixed, { part: sonar, pin: a }, { part: uno, pin: b }).design;
    const f = fixOutcome([target], before, runChecks(fixed, "en"), d, fixed);
    expect(f.targets).toEqual([{ warning: target, result: "fixed" }]);

    // Nothing done: still reported, with the warning as it reads now.
    const same = fixOutcome([target], before, before, d, d);
    expect(same.targets[0]).toMatchObject({ result: "still", now: target });

    // The sensor deleted: not a fix.
    const gone = ops(d, [{ op: "remove_part", part: sonar }]);
    const g = fixOutcome([target], before, runChecks(gone, "en"), d, gone);
    expect(g.targets).toEqual([{ warning: target, result: "deleted", parts: ["HC-SR04 ultrasonic sensor"] }]);

    // A target that was not among the warnings before is no fix of this reply's: it is left out.
    const phantom = { ...target, id: "gone-before:x" };
    expect(fixOutcome([phantom, target], before, runChecks(fixed, "en"), d, fixed).targets).toEqual([{ warning: target, result: "fixed" }]);

    // A new part left unwired is introduced.
    const more = ops(d, [{ op: "add_part", type: "sg90" }]);
    const m = fixOutcome([target], before, runChecks(more, "en"), d, more);
    expect(m.introduced.length).toBeGreaterThan(0);
    expect(m.introduced.every((w) => !before.some((b) => b.id === w.id))).toBe(true);
  });
});

describe("makeProposal and mustPreview", () => {
  it("carries the warnings before and after, touched, removed, and an outcome only for a fix", () => {
    const { d, sonar } = bench();
    const draft = ops(d, [{ op: "add_part", type: "sg90", ref: "s", name: "Pan servo" }]);
    const p = makeProposal(d, draft, "en")!;
    expect(p).toMatchObject({ base: d, draft, status: "pending", outcome: null, removed: [] });
    expect(p.before).toEqual(runChecks(d, "en"));
    expect(p.after).toEqual(runChecks(draft, "en"));
    expect(p.touched.parts).toHaveLength(1);
    expect(checkCounts(d, "en")).toEqual({ problems: 0, todos: runChecks(d, "en").length });
    expect(makeProposal(d, d, "en")).toBeNull();
    const target = p.before.find((w) => w.parts.includes(sonar))!;
    expect(makeProposal(d, draft, "en", [target])!.outcome!.targets[0]).toMatchObject({ result: "still" });
  });

  it("previews a draft that deletes a part, more than ten wires, or brings in an own part", () => {
    const { d, uno, sonar } = bench();
    expect(mustPreview({ base: d, draft: ops(d, [{ op: "add_part", type: "sg90" }]) })).toBe(false);
    expect(mustPreview({ base: d, draft: ops(d, [{ op: "remove_part", part: sonar }]) })).toBe(true);
    expect(mustPreview({ base: d, draft: ops(d, [{ op: "make_part", spec: { name: "Probe", category: "Sensors", pins: [{ label: "GND", kind: "ground" }] } }]) })).toBe(true);

    const servos = ops(d, Array.from({ length: 11 }, (_, i) => ({ op: "add_part", type: "sg90", ref: `s${i}` })));
    let wired = servos;
    const ids = servos.parts.filter((p) => p.type === "sg90").map((p) => p.id);
    for (const id of ids) wired = addWire(wired, { part: id, pin: "gnd" }, { part: uno, pin: "gnd1" }).design;
    const ten = ops(wired, ids.slice(0, 10).map((id) => ({ op: "disconnect", from: { part: id, pin: "gnd" }, to: { part: uno, pin: "gnd1" } })));
    expect(mustPreview({ base: wired, draft: ten })).toBe(false);
    const eleven = ops(wired, ids.map((id) => ({ op: "disconnect", from: { part: id, pin: "gnd" }, to: { part: uno, pin: "gnd1" } })));
    expect(mustPreview({ base: wired, draft: eleven })).toBe(true);
  });
});

// The assistant's edit operations (R154, R213): a closed list, all or nothing,
// on a draft. A name that could mean two things is refused, never guessed.

import { afterEach, describe, expect, it } from "vitest";
import { runChecks } from "../checks";
import { addPart, addWire, renamePart } from "../design/commands";
import { newDesign } from "../design/schema";
import { getPart } from "../parts/catalog";
import { CUSTOM_SOURCE, isCustomPartId } from "../parts/custom";
import { resetCustomParts } from "../parts/customRegistry";
import { resolvePins } from "../parts/types";
import { MAX_OPS, applyOps, specErrors } from "./ops";

afterEach(() => resetCustomParts());

function bench() {
  const uno = addPart(newDesign("Bench"), "arduino-uno-r3", { x: 0, y: 0 });
  const sonar = addPart(uno.design, "hc-sr04", { x: 400, y: 0 });
  return { d: sonar.design, uno: uno.partId!, sonar: sonar.partId! };
}

const ledSpec = {
  name: "Glow strip",
  category: "Helpers",
  description: "From glow-strip.pdf.",
  pins: [
    { label: "VIN", kind: "power-in", minV: 4.5, maxV: 5.5 },
    { label: "GND", kind: "ground" },
    { label: "DIN", kind: "signal-in", follows: "p1" },
  ],
};

describe("edit operations", () => {
  it("place, name and wire a part in one batch, by ref, name and printed label", () => {
    const { d } = bench();
    const r = applyOps(d, [
      { op: "add_part", type: "sg90", ref: "s", name: "Pan servo", near: "Arduino Uno R3" },
      { op: "connect", from: { part: "s", pin: "signal" }, to: { part: "Arduino Uno R3", pin: "D9" } },
      { op: "connect", from: { part: "Pan servo", pin: "GND" }, to: { part: "arduino uno r3", pin: "gnd1" } },
      { op: "set_note", part: "s", note: "turns the sensor" },
    ]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const servo = r.design.parts.find((p) => p.name === "Pan servo")!;
    expect(servo).toMatchObject({ type: "sg90", note: "turns the sensor" });
    expect(r.design.wires).toHaveLength(2);
    expect(r.design.wires[0]).toMatchObject({ a: { part: servo.id, pin: "signal" }, b: { pin: "d9" } });
    expect(r.notes).toEqual([]);
    expect(d.parts).toHaveLength(2); // the design handed in is untouched
  });

  it("puts a new part clear of the others", () => {
    const { d } = bench();
    const r = applyOps(d, [{ op: "add_part", type: "sg90" }, { op: "add_part", type: "sg90" }, { op: "add_part", type: "l298n", near: "HC-SR04 ultrasonic sensor" }]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const spots = r.design.parts.map((p) => `${p.x},${p.y}`);
    expect(new Set(spots).size).toBe(spots.length);
  });

  it("is all or nothing, with one message per bad operation", () => {
    const { d } = bench();
    const r = applyOps(d, [
      { op: "add_part", type: "sg90", ref: "s" },
      { op: "connect", from: { part: "s", pin: "signal" }, to: { part: "Arduino Uno R3", pin: "D99" } },
      { op: "add_part", type: "flux-capacitor" },
      { op: "teleport" },
    ]);
    expect(r).toMatchObject({ ok: false });
    if (r.ok) return;
    expect(r.errors).toHaveLength(3);
    expect(r.errors[0]).toMatch(/^#2: Arduino Uno R3 has no pin "D99"; its pins are: /);
    expect(r.errors[1]).toMatch(/^#3: unknown part type "flux-capacitor"/);
    expect(r.errors[2]).toMatch(/^#4: unknown op "teleport"/);
  });

  it("refuses a name that could mean two parts, and a pin label that could mean two pins", () => {
    let { d } = bench();
    const second = addPart(d, "hc-sr04", { x: 400, y: 300 });
    d = renamePart(second.design, second.partId!, "HC-SR04 ultrasonic sensor");
    const twin = applyOps(d, [{ op: "remove_part", part: "HC-SR04 ultrasonic sensor" }]);
    expect(twin.ok || twin.errors[0]).toMatch(/names 2 parts; use the part's id/);
    const gnd = applyOps(d, [{ op: "connect", from: { part: second.partId!, pin: "GND" }, to: { part: "Arduino Uno R3", pin: "GND" } }]);
    expect(gnd.ok || gnd.errors[0]).toMatch(/"GND" matches \d+ pins of Arduino Uno R3; use a pin id/);
  });

  it("settings take only what the part allows; a wire that exists is not a mistake; disconnect removes it", () => {
    const { d, uno, sonar } = bench();
    expect(applyOps(d, [{ op: "set_setting", part: uno, setting: "nope", value: true }])).toMatchObject({ ok: false });
    const wired = addWire(d, { part: sonar, pin: "trig" }, { part: uno, pin: "d9" }).design;
    const again = applyOps(wired, [{ op: "connect", from: { part: sonar, pin: "Trig" }, to: { part: uno, pin: "D9" } }]);
    expect(again).toMatchObject({ ok: true });
    expect(again.ok && again.design.wires).toHaveLength(1);
    const cut = applyOps(wired, [{ op: "disconnect", from: { part: uno, pin: "D9" }, to: { part: sonar, pin: "Trig" } }]);
    expect(cut.ok && cut.design.wires).toHaveLength(0);
    expect(applyOps(d, [{ op: "disconnect", from: { part: uno, pin: "D9" }, to: { part: sonar, pin: "Trig" } }])).toMatchObject({ ok: false });
  });

  it("never throws on junk, and caps a batch", () => {
    const { d } = bench();
    for (const junk of [
      null, 3, "x", {}, [], [null], [3], [{}], [{ op: "connect" }], [{ op: "connect", from: 1, to: 2 }], [{ op: "add_part", type: 7 }],
      [{ op: "set_note", part: "Arduino Uno R3", note: 5 }], [{ op: "set_color", part: "Arduino Uno R3" }], [{ op: "replace_part", part: "Arduino Uno R3" }],
      [{ op: "make_part" }], [{ op: "make_part", spec: [] }], [{ op: "make_part", spec: { pins: "x" } }], [{ op: "make_part", spec: { name: "x", category: "Sensors", pins: [null, 3] } }],
    ])
      expect(applyOps(d, junk), JSON.stringify(junk)).toMatchObject({ ok: false });
    expect(applyOps(d, Array.from({ length: MAX_OPS + 1 }, () => ({ op: "add_part", type: "sg90" })))).toMatchObject({ ok: false });
  });
});

describe("replace_part", () => {
  it("swaps the type in place, and notes each wire kept and dropped by name and printed label", () => {
    const { d, uno, sonar } = bench();
    let e = addWire(d, { part: sonar, pin: "trig" }, { part: uno, pin: "d9" }).design;
    e = addWire(e, { part: sonar, pin: "vcc" }, { part: uno, pin: "ioref" }).design;
    e = addWire(e, { part: sonar, pin: "gnd" }, { part: uno, pin: "gnd3" }).design;
    const r = applyOps(e, [{ op: "replace_part", part: "Arduino Uno R3", type: "arduino-nano" }]);
    if (!r.ok) throw new Error(r.errors.join());
    expect(r.design.parts.find((p) => p.id === uno)).toMatchObject({ type: "arduino-nano", name: "Arduino Nano" });
    expect(r.notes).toEqual([
      "Replaced Arduino Uno R3 (arduino-uno-r3) with Arduino Nano (arduino-nano); its settings are the new part's defaults.",
      "- kept: Arduino Uno R3 D9 → Arduino Nano D9 (by pin id; the wire goes to HC-SR04 ultrasonic sensor Trig)",
      "- kept: Arduino Uno R3 GND → Arduino Nano GND (by printed label; the wire goes to HC-SR04 ultrasonic sensor GND)",
      "- dropped: the wire from Arduino Uno R3 IOREF to HC-SR04 ultrasonic sensor VCC: the new part has no pin with that id or printed label",
    ]);
    expect(r.design.wires).toHaveLength(2);
  });

  it("refuses the same type and an unknown one", () => {
    const { d } = bench();
    expect(applyOps(d, [{ op: "replace_part", part: "Arduino Uno R3", type: "arduino-uno-r3" }])).toMatchObject({ ok: false });
    expect(applyOps(d, [{ op: "replace_part", part: "Arduino Uno R3", type: "flux" }])).toMatchObject({ ok: false });
  });
});

describe("set_color", () => {
  it("takes a named accent or empty to clear, and nothing else", () => {
    const { d, sonar } = bench();
    const r = applyOps(d, [{ op: "set_color", part: sonar, color: "Violet" }]);
    expect(r.ok && r.design.parts.find((p) => p.id === sonar)!.color).toBe("violet");
    if (!r.ok) return;
    const cleared = applyOps(r.design, [{ op: "set_color", part: sonar, color: "" }]);
    expect(cleared.ok && "color" in cleared.design.parts.find((p) => p.id === sonar)!).toBe(false);
    const bad = applyOps(d, [{ op: "set_color", part: sonar, color: "#ff0000" }]);
    expect(bad.ok || bad.errors[0]).toMatch(/isn't one Vizio draws; use one of blue, cyan/);
  });
});

describe("make_part", () => {
  it("makes an own part from a spec, places it, and later operations in the batch reach it by ref", () => {
    const { d } = bench();
    const r = applyOps(d, [
      { op: "make_part", ref: "strip", spec: ledSpec, near: "Arduino Uno R3" },
      { op: "connect", from: { part: "strip", pin: "DIN" }, to: { part: "Arduino Uno R3", pin: "D6" } },
      { op: "connect", from: { part: "strip", pin: "VIN" }, to: { part: "Arduino Uno R3", pin: "5V" } },
      { op: "connect", from: { part: "strip", pin: "GND" }, to: { part: "Arduino Uno R3", pin: "gnd1" } },
      { op: "add_part", type: "strip", ref: "second" },
    ]);
    if (!r.ok) throw new Error(r.errors.join());
    const spec = r.design.customParts![0]!;
    expect(isCustomPartId(spec.id)).toBe(true);
    expect(spec.pins.map((p) => [p.id, p.label])).toEqual([["p1", "VIN"], ["p2", "GND"], ["p3", "DIN"]]);
    const placed = r.design.parts.filter((p) => p.type === spec.id);
    expect(placed.map((p) => p.name)).toEqual(["Glow strip", "Glow strip 2"]);
    expect(r.design.wires).toHaveLength(3);
    expect(r.notes[0]).toMatch(/^Made the maker's own part "Glow strip" \(type custom-/);
    // getPart finds it, as an own part: every figure an estimate from no document.
    const def = getPart(spec.id)!;
    const vin = resolvePins(def, {}).find((p) => p.id === "p1")!;
    expect(vin.minInVolts).toEqual({ value: 4.5, source: CUSTOM_SOURCE, estimate: true });
    expect(vin.drawMa).toBeUndefined(); // a figure the spec didn't give stays blank
    // and the checks on the draft see it
    expect(runChecks(r.design, "en").every((w) => !w.parts.includes(placed[0]!.id) || w.severity !== "problem")).toBe(true);
    expect(d.customParts).toBeUndefined();
  });

  it("an id the model sends is replaced; a bad spec is refused with what is wrong, in words it can act on", () => {
    const { d } = bench();
    const r = applyOps(d, [{ op: "make_part", spec: { ...ledSpec, id: "custom-00000000-0000-4000-8000-000000000001" } }]);
    expect(r.ok && r.design.customParts![0]!.id).not.toBe("custom-00000000-0000-4000-8000-000000000001");
    const bad = applyOps(d, [
      {
        op: "make_part",
        spec: { name: "Thing", category: "Robots", pins: [{ label: "VCC", kind: "power-in", maxV: 500 }, { label: "VCC", kind: "ground", colour: "red" }] },
      },
    ]);
    expect(bad.ok).toBe(false);
    if (bad.ok) return;
    expect(bad.errors[0]).toMatch(/^#1: the part's spec was refused: /);
    expect(bad.errors[0]).toContain("spec.category");
    expect(bad.errors[0]).toContain("spec.pins[0].maxV");
    expect(bad.errors[0]).toContain("spec.pins[1] has fields a spec doesn't take: colour");
    const dup = applyOps(d, [{ op: "make_part", spec: { name: "Thing", category: "Sensors", pins: [{ label: "VCC", kind: "power-in" }, { label: "VCC", kind: "ground" }] } }]);
    expect(dup.ok || dup.errors[0]).toMatch(/spec\.pins\[1\]\.label is used by another pin too/);
    expect(specErrors({ id: "custom-00000000-0000-4000-8000-000000000001", name: "X", category: "Sensors", pins: [{ id: "p1", label: "A", kind: "ground" }] })).toEqual([]);
  });

  it("a made part replaces a catalog part in the same batch, by ref", () => {
    const { d, sonar, uno } = bench();
    const e = addWire(d, { part: sonar, pin: "gnd" }, { part: uno, pin: "gnd1" }).design;
    const r = applyOps(e, [
      { op: "make_part", ref: "probe", spec: { name: "Probe", category: "Sensors", pins: [{ label: "GND", kind: "ground" }, { label: "OUT", kind: "signal-out" }] } },
      { op: "remove_part", part: "probe" },
      { op: "replace_part", part: sonar, type: "probe" },
    ]);
    if (!r.ok) throw new Error(r.errors.join());
    const p = r.design.parts.find((x) => x.id === sonar)!;
    expect(isCustomPartId(p.type)).toBe(true);
    expect(r.design.wires).toHaveLength(1); // GND by its printed label
    expect(r.design.customParts).toHaveLength(1);
  });
});

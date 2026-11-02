import { describe, expect, it } from "vitest";
import { getPart } from "../parts/catalog";
import { defaultSettings } from "../parts/types";
import {
  addPart, addWire, deletePart, deleteWire, duplicatePart, movePart,
  renameDesign, renamePart, setPrice, setSetting,
} from "./commands";
import { newDesign, parseDesign } from "./schema";
import { MAX_PARTS, MAX_WIRES } from "./types";
import { withParts, withWires } from "../test/limits";

const at = { x: 10, y: 20 };
function setup() {
  let d = newDesign();
  const u = addPart(d, "arduino-uno-r3", at);
  const m = addPart(u.design, "tt-gear-motor", at);
  return { d: m.design, uno: u.partId!, motor: m.partId! };
}

describe("commands", () => {
  it("addPart uses catalog defaults", () => {
    const { design, partId } = addPart(newDesign(), "arduino-uno-r3", at);
    const p = design.parts.find((x) => x.id === partId)!;
    const def = getPart("arduino-uno-r3")!;
    expect(p.settings).toEqual(defaultSettings(def));
    expect(p.name).toBe(def.name);
  });

  it("second part of same type is numbered", () => {
    const a = addPart(newDesign(), "tt-gear-motor", at);
    const b = addPart(a.design, "tt-gear-motor", at);
    expect(b.design.parts[1].name).toBe("TT gear motor 2");
  });

  it("deletePart removes its wires", () => {
    const { d, uno, motor } = setup();
    const w = addWire(d, { part: uno, pin: "d9" }, { part: motor, pin: "m1" });
    expect(w.wireId).not.toBeNull();
    const out = deletePart(w.design, motor);
    expect(out.wires).toHaveLength(0);
    expect(out.parts).toHaveLength(1);
    expect(deletePart(out, "nope")).toBe(out);
  });

  it("addWire ignores self and duplicates", () => {
    const { d, uno, motor } = setup();
    const a = { part: uno, pin: "d9" };
    const b = { part: motor, pin: "m1" };
    const self = addWire(d, a, a);
    expect(self.wireId).toBeNull();
    expect(self.design).toBe(d);
    const w = addWire(d, a, b);
    expect(addWire(w.design, a, b).design).toBe(w.design);
    expect(addWire(w.design, b, a).wireId).toBeNull();
    const bad = addWire(d, a, { part: motor, pin: "zzz" });
    expect(bad.wireId).toBeNull();
    expect(bad.design).toBe(d);
  });

  it("addWire allows two wires on one pin", () => {
    const { d, uno, motor } = setup();
    const w1 = addWire(d, { part: uno, pin: "d9" }, { part: motor, pin: "m1" });
    const w2 = addWire(w1.design, { part: uno, pin: "d9" }, { part: motor, pin: "m2" });
    expect(w2.wireId).not.toBeNull();
    expect(w2.design.wires).toHaveLength(2);
    expect(deleteWire(w2.design, w2.wireId!).wires).toHaveLength(1);
  });

  it("renamePart caps length", () => {
    const { d, uno } = setup();
    expect(renamePart(d, uno, "x".repeat(100)).parts[0].name).toHaveLength(60);
    expect(renamePart(d, uno, "   ")).toBe(d);
    expect(renameDesign(d, "  ")).toBe(d);
    expect(renameDesign(d, "y".repeat(100)).name).toHaveLength(60);
  });

  it("setPrice validates", () => {
    const d0 = newDesign();
    const set = setPrice(d0, "tt-gear-motor", "12.5");
    expect(set.design.prices["tt-gear-motor"]).toBe(12.5);
    expect(setPrice(set.design, "tt-gear-motor", "").design.prices).toEqual({});
    for (const bad of ["-1", "abc", "20000", "1e9", "NaN"]) {
      const r = setPrice(set.design, "tt-gear-motor", bad);
      expect(r.error).toBe("Enter a price between $0 and $10,000.");
      expect(r.design).toBe(set.design);
    }
    expect(setPrice(d0, "tt-gear-motor", "1.239").design.prices["tt-gear-motor"]).toBe(1.24);
  });

  it("setSetting rejects unknown keys and wrong types", () => {
    let d = newDesign();
    const u = addPart(d, "arduino-uno-r3", at);
    const l = addPart(u.design, "lm2596", at);
    d = l.design;
    expect(setSetting(d, u.partId!, "usb", true).parts[0].settings.usb).toBe(true);
    expect(setSetting(d, u.partId!, "nope", true)).toBe(d);
    expect(setSetting(d, u.partId!, "usb", "yes")).toBe(d);
    expect(setSetting(d, l.partId!, "outVolts", 5).parts[1].settings.outVolts).toBe(5);
    expect(setSetting(d, l.partId!, "outVolts", 99)).toBe(d);
    expect(setSetting(d, l.partId!, "outVolts", NaN)).toBe(d);
  });

  it("movePart and duplicatePart", () => {
    const { d, uno, motor } = setup();
    expect(movePart(d, uno, at)).toBe(d);
    expect(movePart(d, uno, { x: 1, y: 2 }).parts[0].x).toBe(1);
    expect(movePart(d, uno, { x: NaN, y: 2 })).toBe(d);
    const w = addWire(d, { part: uno, pin: "d9" }, { part: motor, pin: "m1" });
    const dup = duplicatePart(w.design, motor);
    const copy = dup.design.parts.find((p) => p.id === dup.partId!)!;
    expect(copy.x).toBe(34);
    expect(copy.name).toBe("TT gear motor 2");
    expect(dup.design.wires).toHaveLength(1);
  });
});

// Designs over the caps fail to load, so editing never goes past them.
describe("part and wire caps", () => {
  it("the caps are 200 parts and 600 wires", () => {
    expect(MAX_PARTS).toBe(200);
    expect(MAX_WIRES).toBe(600);
  });

  it("addPart adds the last part up to the cap, then refuses", () => {
    const almost = withParts(newDesign(), MAX_PARTS - 1);
    const last = addPart(almost, "sg90", at);
    expect(last.design.parts).toHaveLength(MAX_PARTS);
    expect(last.partId).not.toBeNull();
    const over = addPart(last.design, "sg90", at);
    expect(over.design).toBe(last.design);
    expect(over.partId).toBeNull();
  });

  it("duplicatePart refuses at the cap", () => {
    const full = withParts(newDesign(), MAX_PARTS);
    const r = duplicatePart(full, full.parts[0].id);
    expect(r.design).toBe(full);
    expect(r.partId).toBeNull();
    const below = withParts(newDesign(), MAX_PARTS - 1);
    expect(duplicatePart(below, below.parts[0].id).design.parts).toHaveLength(MAX_PARTS);
  });

  it("addWire adds the last wire up to the cap, then refuses", () => {
    const { d, uno, motor } = setup();
    const almost = withWires(d, MAX_WIRES - 1);
    const last = addWire(almost, { part: uno, pin: "d9" }, { part: motor, pin: "m1" });
    expect(last.design.wires).toHaveLength(MAX_WIRES);
    expect(last.wireId).not.toBeNull();
    const over = addWire(last.design, { part: uno, pin: "d10" }, { part: motor, pin: "m2" });
    expect(over.design).toBe(last.design);
    expect(over.wireId).toBeNull();
    expect(over.atLimit).toBe(true);
  });

  it("other refused wires aren't reported as the cap", () => {
    const { d, uno } = setup();
    expect(addWire(d, { part: uno, pin: "d9" }, { part: uno, pin: "d9" }).atLimit).toBeFalsy();
  });

  it("a design edited up to the caps still loads", () => {
    const { d, uno, motor } = setup();
    let full = withWires(d, MAX_WIRES - 1);
    full = addWire(full, { part: uno, pin: "d9" }, { part: motor, pin: "m1" }).design;
    full = withParts(full, MAX_PARTS - 1);
    full = addPart(full, "sg90", at).design;
    full = addPart(full, "sg90", at).design; // refused
    full = duplicatePart(full, uno).design; // refused
    const back = parseDesign(JSON.parse(JSON.stringify(full)));
    expect(back.parts).toHaveLength(MAX_PARTS);
    expect(back.wires).toHaveLength(MAX_WIRES);
  });
});

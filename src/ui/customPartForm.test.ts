// The form's model (rulings R151): what the maker typed becomes the spec as
// typed, blank figures stay blank, each field to fix gets one message in the
// form's order, and every spec it makes passes the strict check a design's
// definitions get.

import { describe, expect, it } from "vitest";
import { CUSTOM_PARTS } from "../i18n/customParts";
import { parseCustomPart } from "../parts/custom";
import { driver, i2c, motor, sensor } from "../parts/customTesting";
import { blankPin, checkDraft, draftFrom, newDraft, nextPinId, pinKey } from "./customPartForm";

const m = CUSTOM_PARTS.en.errors;

describe("the form's model", () => {
  it("gives back exactly the spec it was opened on, and that spec passes the strict check", () => {
    for (const s of [sensor(), i2c(), motor(), driver()]) {
      const { errors, spec } = checkDraft(draftFrom(s), m);
      expect(errors).toEqual([]);
      expect(spec).toEqual(parseCustomPart(s));
      expect(parseCustomPart(spec)).toEqual(spec);
    }
  });

  it("starts a new part with VCC and GND labelled and no figure filled in", () => {
    const d = newDraft();
    expect(d.pins.map((p) => [p.id, p.label, p.kind])).toEqual([
      ["p1", "VCC", "power-in"],
      ["p2", "GND", "ground"],
    ]);
    const { spec } = checkDraft({ ...d, name: "Bare" }, m);
    expect(spec!.pins).toEqual([
      { id: "p1", label: "VCC", kind: "power-in", required: true },
      { id: "p2", label: "GND", kind: "ground", required: true },
    ]);
  });

  it("keeps a figure as typed: no rounding, and a field another kind uses never reaches the spec", () => {
    const d = newDraft();
    d.name = "Exact";
    d.pins[0] = { ...d.pins[0], minV: "3.14159", maxV: "5", volts: "12", levelV: "3.3" };
    const { spec } = checkDraft(d, m);
    expect(spec!.pins[0]).toEqual({ id: "p1", label: "VCC", kind: "power-in", required: true, minV: 3.14159, maxV: 5 });
  });

  it("refuses what isn't a plain number in range, one message per field, in the form's order", () => {
    const d = newDraft();
    d.pins[0] = { ...d.pins[0], minV: "-1", maxV: "1e3", peakMa: "abc", typicalMa: "20001" };
    d.pins.push({ ...blankPin("p3", "signal-in", "IN"), levelMode: "fixed", levelV: "0" });
    d.pins.push({ ...blankPin("p4", "signal-out", "IN"), levelMode: "follows", follows: "p2" });
    const { errors, spec } = checkDraft(d, m);
    expect(spec).toBeNull();
    expect(errors).toEqual([
      { key: "name", message: m.name },
      { key: pinKey("p1", "minV"), message: m.number(0, 60, "V") },
      { key: pinKey("p1", "maxV"), message: m.number(0, 60, "V") },
      { key: pinKey("p1", "peakMa"), message: m.number(0, 20000, "mA") },
      { key: pinKey("p1", "typicalMa"), message: m.number(0, 20000, "mA") },
      { key: pinKey("p3", "levelV"), message: m.level(60) },
      { key: pinKey("p4", "label"), message: m.labelTaken },
      { key: pinKey("p4", "levelMode"), message: m.followsGone },
    ]);
  });

  it("needs a pin, and a power out pin to make its own power", () => {
    const d = { ...newDraft(), name: "Empty", pins: [], makesPower: true };
    expect(checkDraft(d, m).errors.map((e) => e.key)).toEqual(["makesPower", "pins"]);
  });

  it("refuses control characters and over-long text, and trims what it keeps", () => {
    const d = newDraft();
    d.name = "  Probe  ";
    d.description = "Line\nbreak";
    d.pins[0].label = "X".repeat(17);
    const { errors } = checkDraft(d, m);
    expect(errors).toEqual([
      { key: "description", message: m.chars },
      { key: pinKey("p1", "label"), message: m.tooLong(16) },
    ]);
    d.description = "";
    d.pins[0].label = " VCC ";
    expect(checkDraft(d, m).spec).toMatchObject({ name: "Probe", pins: [{ label: "VCC" }, { label: "GND" }] });
  });

  it("gives each new pin the next free id", () => {
    expect(nextPinId([{ id: "p1" }, { id: "p3" }])).toBe("p2");
    expect(nextPinId([])).toBe("p1");
  });
});

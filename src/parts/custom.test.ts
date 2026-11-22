// The maker's own parts (rulings R151): the strict spec check, the PartDef
// built from a spec, and the registry getPart reads them from.

import { afterEach, describe, expect, it } from "vitest";
import { CATALOG, allParts, getPart } from "./catalog";
import {
  CUSTOM_ID_RE,
  CUSTOM_PINS_MAX,
  CUSTOM_SOURCE,
  canonicalSpec,
  customPartDef,
  parseCustomPart,
  type CustomPartSpec,
} from "./custom";
import { customPartSpec, registeredCustomParts, resetCustomParts, setDesignCustomParts, setLibraryCustomParts } from "./customRegistry";
import { I2C_ID, SENSOR_ID, i2c, driver, motor, sensor, useLibrary } from "./customTesting";
import { resolvePins, type Figure, type PinDef } from "./types";

afterEach(() => resetCustomParts());

const figures = (pin: PinDef): Figure[] =>
  (["logic", "maxSignalVolts", "volts", "maxVolts", "maxCurrentMa", "minInVolts", "maxInVolts", "drawMa", "typicalMa"] as const)
    .map((k) => pin[k])
    .filter((f): f is Figure => !!f && "value" in f);

describe("a spec", () => {
  it("is accepted as the form makes it, in its canonical form", () => {
    for (const s of [sensor(), i2c(), motor(), driver()]) expect(parseCustomPart(s)).toEqual(canonicalSpec(s));
  });

  const bad: [string, (s: CustomPartSpec) => unknown][] = [
    ["an extra key on the part", (s) => ({ ...s, sources: ["https://evil.example"] })],
    ["an extra key on a pin", (s) => ({ ...s, pins: [{ ...s.pins[0], colour: "red" }, ...s.pins.slice(1)] })],
    ["a __proto__ key from JSON", (s) => JSON.parse(JSON.stringify(s).replace('"name":', '"__proto__":{"polluted":1},"name":'))],
    ["a constructor key", (s) => ({ ...s, constructor: { prototype: {} } })],
    ["a catalog id", (s) => ({ ...s, id: "arduino-uno-r3" })],
    ["an id that isn't the custom form", (s) => ({ ...s, id: "custom-1" })],
    ["an empty name", (s) => ({ ...s, name: "" })],
    ["a name with spaces around it", (s) => ({ ...s, name: " Probe " })],
    ["a 61-character name", (s) => ({ ...s, name: "x".repeat(61) })],
    ["a line break in a name", (s) => ({ ...s, name: "Soil\nprobe" })],
    ["a right-to-left override in a label", (s) => ({ ...s, pins: [{ ...s.pins[0], label: "V‮CC" }, ...s.pins.slice(1)] })],
    ["an over-long label", (s) => ({ ...s, pins: [{ ...s.pins[0], label: "L".repeat(17) }, ...s.pins.slice(1)] })],
    ["an empty label", (s) => ({ ...s, pins: [{ ...s.pins[0], label: "" }, ...s.pins.slice(1)] })],
    ["a 201-character description", (s) => ({ ...s, description: "d".repeat(201) })],
    ["no pins", (s) => ({ ...s, pins: [] })],
    ["500 pins", (s) => ({ ...s, pins: Array.from({ length: 500 }, (_, i) => ({ id: `p${i + 1}`, label: `P${i + 1}`, kind: "ground" })) })],
    [`${CUSTOM_PINS_MAX + 1} pins`, (s) => ({ ...s, pins: Array.from({ length: CUSTOM_PINS_MAX + 1 }, (_, i) => ({ id: `p${i + 1}`, label: `P${i + 1}`, kind: "ground" })) })],
    ["a pin kind outside the six", (s) => ({ ...s, pins: [{ id: "p1", label: "X", kind: "io" }] })],
    ["a board category", (s) => ({ ...s, category: "Boards" })],
    ["a negative voltage", (s) => ({ ...s, pins: [{ ...s.pins[0], minV: -5 }, ...s.pins.slice(1)] })],
    ["a voltage above 60 V", (s) => ({ ...s, pins: [{ ...s.pins[0], maxV: 230 }, ...s.pins.slice(1)] })],
    ["a negative current", (s) => ({ ...s, pins: [{ ...s.pins[0], peakMa: -1 }, ...s.pins.slice(1)] })],
    ["a number given as text", (s) => ({ ...s, pins: [{ ...s.pins[0], maxV: "5" }, ...s.pins.slice(1)] })],
    ["Infinity, as JSON can't carry it but an object can", (s) => ({ ...s, pins: [{ ...s.pins[0], maxV: Infinity }, ...s.pins.slice(1)] })],
    ["the lowest voltage above the highest", (s) => ({ ...s, pins: [{ ...s.pins[0], minV: 5, maxV: 3.3 }, ...s.pins.slice(1)] })],
    ["two pins with one id", (s) => ({ ...s, pins: [s.pins[0], { ...s.pins[1], id: "p1" }, s.pins[2]] })],
    ["two pins with one label", (s) => ({ ...s, pins: [s.pins[0], { ...s.pins[1], label: "VCC" }, s.pins[2]] })],
    ["a pin id outside p1–p999", (s) => ({ ...s, pins: [{ ...s.pins[0], id: "vcc" }, s.pins[1], { ...s.pins[2], follows: "vcc" }] })],
    ["a level that follows a pin that isn't a power input", (s) => ({ ...s, pins: [s.pins[0], s.pins[1], { ...s.pins[2], follows: "p2" }] })],
    ["a level that is both a voltage and follows a pin", (s) => ({ ...s, pins: [s.pins[0], s.pins[1], { ...s.pins[2], level: 3.3 }] })],
    ["a zero logic level", (s) => ({ ...s, pins: [s.pins[0], s.pins[1], { id: "p3", label: "OUT", kind: "signal-out", level: 0 }] })],
    ["an input's need on an output", (s) => ({ ...s, pins: [s.pins[0], s.pins[1], { id: "p3", label: "OUT", kind: "signal-out", needs: "pwm" }] })],
    ["makes its own power with no power out pin", (s) => ({ ...s, makesPower: true })],
    ["a string for a boolean", (s) => ({ ...s, pins: [{ ...s.pins[0], required: "yes" }, ...s.pins.slice(1)] })],
  ];
  for (const [what, change] of bad)
    it(`is refused with ${what}`, () => {
      expect(parseCustomPart(change(sensor()))).toBeNull();
    });

  it("is refused when it isn't an object at all", () => {
    for (const x of [null, undefined, 1, "custom", [], [sensor()]]) expect(parseCustomPart(x)).toBeNull();
  });

  it("keeps a label that looks like markup exactly as typed: text, never code", () => {
    const s = sensor();
    s.name = "<img src=x onerror=alert(1)>";
    s.pins[2] = { ...s.pins[2], label: "<script>" };
    const parsed = parseCustomPart(s)!;
    expect(parsed.name).toBe("<img src=x onerror=alert(1)>");
    expect(parsed.pins[2].label).toBe("<script>");
  });
});

describe("the PartDef", () => {
  it("carries every figure as the maker's own: one fixed source that is not a URL, marked an estimate", () => {
    const def = customPartDef(i2c());
    expect(def.sources).toEqual([CUSTOM_SOURCE]);
    expect(CUSTOM_SOURCE).not.toMatch(/^https?:/);
    const pins = resolvePins(def, {});
    const figs = pins.flatMap(figures);
    expect(figs.length).toBeGreaterThan(0);
    for (const f of figs) {
      expect(def.sources).toContain(f.source);
      expect(f.estimate).toBe(true);
    }
  });

  it("fills in nothing: a blank figure is no figure", () => {
    const def = customPartDef({
      id: SENSOR_ID,
      name: "Bare",
      category: "Helpers",
      pins: [
        { id: "p1", label: "VCC", kind: "power-in" },
        { id: "p2", label: "IN", kind: "signal-in" },
        { id: "p3", label: "OUT", kind: "power-out" },
        { id: "p4", label: "M", kind: "motor" },
      ],
    });
    for (const pin of resolvePins(def, {})) {
      expect(figures(pin), pin.id).toEqual([]);
      expect(pin.required, pin.id).toBeUndefined();
      expect(pin.tolerant5V, pin.id).toBeUndefined();
      expect(pin.needs, pin.id).toBeUndefined();
    }
    expect(def.description).toBe("");
    expect(def.alwaysPowered).toBeUndefined();
  });

  it("has the restricted shape: no settings, ports, ties, switches or camera; never a board", () => {
    for (const s of [sensor(), i2c(), motor(), driver()]) {
      const def = customPartDef(s);
      expect(def.settings).toBeUndefined();
      expect(def.ports).toBeUndefined();
      expect(def.ties).toBeUndefined();
      expect(def.switches).toBeUndefined();
      expect(def.camera).toBeUndefined();
      expect(def.category).not.toBe("Boards");
    }
  });

  it("maps each kind of pin to the catalog's own fields", () => {
    const pins = resolvePins(customPartDef(i2c()), {});
    expect(pins.map((p) => p.kind)).toEqual(["power-in", "ground", "input", "input"]);
    expect(pins[0]).toMatchObject({ minInVolts: { value: 3 }, maxInVolts: { value: 5.5 }, drawMa: { value: 1 }, required: true });
    expect(pins[0].typicalMa).toBeUndefined();
    expect(pins[2]).toMatchObject({ logic: { followsPin: "p1" }, tolerant5V: true, needs: ["i2c-sda"] });
    expect(pins[3].needs).toEqual(["i2c-scl"]);
    const out = resolvePins(
      customPartDef({
        id: SENSOR_ID,
        name: "Outs",
        category: "Power",
        makesPower: true,
        pins: [
          { id: "p1", label: "A", kind: "signal-out", level: 3.3, needs: "analog" },
          { id: "p2", label: "TX", kind: "signal-out", level: 3.3, needs: "serial" },
          { id: "p3", label: "RX", kind: "signal-in", level: 3.3, needs: "serial" },
          { id: "p4", label: "+", kind: "power-out", volts: 7.4, maxMa: 2000 },
          { id: "p5", label: "M", kind: "motor", peakMa: 800 },
        ],
      }),
      {},
    );
    expect(out[0]).toMatchObject({ kind: "output", logic: { value: 3.3 }, analogOut: true });
    expect(out[0].needs).toBeUndefined();
    expect(out[1].needs).toEqual(["uart-rx"]);
    expect(out[2].needs).toEqual(["uart-tx"]);
    expect(out[3]).toMatchObject({ kind: "power-out", volts: { value: 7.4 }, maxCurrentMa: { value: 2000 } });
    expect(out[4]).toMatchObject({ kind: "motor-in", drawMa: { value: 800 } });
  });

  it("puts up to four pins down the left and splits more in header order", () => {
    expect(resolvePins(customPartDef(i2c()), {}).map((p) => p.side)).toEqual(["left", "left", "left", "left"]);
    const five = { ...sensor(), pins: [...i2c().pins, { id: "p5", label: "INT", kind: "signal-out" as const }] };
    expect(resolvePins(customPartDef(five), {}).map((p) => p.side)).toEqual(["left", "left", "left", "right", "right"]);
  });
});

describe("the registry", () => {
  it("no catalog id has the own-part form, so an own part can never stand for one", () => {
    for (const p of CATALOG) expect(CUSTOM_ID_RE.test(p.id), p.id).toBe(false);
  });

  it("getPart finds a part in the library, and the open design's copy before the library's", () => {
    expect(getPart(SENSOR_ID)).toBeUndefined();
    useLibrary(sensor());
    expect(getPart(SENSOR_ID)?.name).toBe("Soil probe");
    setDesignCustomParts([{ ...sensor(), name: "Soil probe (old)" }]);
    expect(getPart(SENSOR_ID)?.name).toBe("Soil probe (old)");
    expect(customPartSpec(SENSOR_ID)?.name).toBe("Soil probe (old)");
    setDesignCustomParts(undefined);
    expect(getPart(SENSOR_ID)?.name).toBe("Soil probe");
  });

  it("never answers a catalog id, whatever it is given", () => {
    const fake = { ...sensor(), id: "arduino-uno-r3", name: "Not an Uno" };
    setLibraryCustomParts([fake]);
    setDesignCustomParts([fake]);
    expect(getPart("arduino-uno-r3")?.name).toBe("Arduino Uno R3");
    expect(registeredCustomParts()).toEqual([]);
  });

  it("allParts lists the catalog, then the own parts", () => {
    useLibrary(sensor(), i2c());
    const ids = allParts().map((p) => p.id);
    expect(ids.slice(0, CATALOG.length)).toEqual(CATALOG.map((p) => p.id));
    expect(ids.slice(CATALOG.length)).toEqual([SENSOR_ID, I2C_ID]);
  });

  it("builds one PartDef per spec object, so caches keyed on it hold", () => {
    const s = sensor();
    expect(customPartDef(s)).toBe(customPartDef(s));
    expect(customPartDef({ ...s })).not.toBe(customPartDef(s));
  });
});

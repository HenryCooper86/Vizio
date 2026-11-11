// Designs that carry the maker's own parts (rulings R151): they travel in the
// design, so a JSON backup and a share link open anywhere; what arrives is
// checked strictly; the commands keep the copies in step with the parts.

import { afterEach, describe, expect, it } from "vitest";
import { designJson, importDesignJson } from "../export/json";
import { CUSTOM_PARTS_PER_DESIGN, type CustomPartSpec } from "../parts/custom";
import { resetCustomParts, setDesignCustomParts } from "../parts/customRegistry";
import { I2C_ID, MOTOR_ID, SENSOR_ID, i2c, motor, sensor, useLibrary } from "../parts/customTesting";
import { MAX_PAYLOAD_CHARS, decodeShare, encodeShare } from "../share/share";
import { addPart, addWire, deletePart, duplicatePart, setPrice, updateCustomPart } from "./commands";
import { CodedError } from "./errors";
import { newDesign, parseDesign } from "./schema";
import type { Design } from "./types";
import v1Designs from "./v1Designs.fixture.json";

afterEach(() => resetCustomParts());

/** An Uno with the sensor wired to it, the sensor placed from the library. */
function withSensor(): { d: Design; uno: string; probe: string } {
  useLibrary(sensor(), i2c(), motor());
  let d = newDesign("Garden");
  const a = addPart(d, "arduino-uno-r3", { x: 0, y: 0 });
  const b = addPart(a.design, SENSOR_ID, { x: 300, y: 0 });
  d = b.design;
  for (const [p, q] of [
    ["p1", "3v3"],
    ["p2", "gnd1"],
    ["p3", "a0"],
  ])
    d = addWire(d, { part: b.partId!, pin: p }, { part: a.partId!, pin: q }).design;
  return { d, uno: a.partId!, probe: b.partId! };
}

/** The design as it would arrive from elsewhere: JSON, read back. */
const raw = (d: Design): Record<string, unknown> => JSON.parse(JSON.stringify(d));
const damaged = (x: unknown) => {
  try {
    parseDesign(x);
  } catch (e) {
    return e instanceof CodedError ? e.code : "other";
  }
  return "accepted";
};

describe("a design carrying own parts", () => {
  it("places a part from the library with its copy, and parses back the same, on a device that has no library", () => {
    const { d } = withSensor();
    expect(d.customParts?.map((s) => s.id)).toEqual([SENSOR_ID]);
    resetCustomParts(); // another device: no library, no open design
    const back = parseDesign(raw(d));
    expect(back).toEqual(d);
  });

  it("round-trips through a JSON backup and a share link", async () => {
    const { d } = withSensor();
    resetCustomParts();
    const imported = importDesignJson(designJson(d));
    expect(imported.customParts).toEqual(d.customParts);
    expect(imported.parts).toEqual(d.parts);
    const link = await encodeShare(d, "https://vizio.example/");
    const opened = await decodeShare(link.slice(link.indexOf("#d=") + 3));
    expect(opened).toEqual(d);
  });

  it("keeps only the copies of parts it places, in the order it first places them", () => {
    const { d } = withSensor();
    const extra = raw({ ...d, customParts: [motor(), ...(d.customParts ?? []), i2c()] });
    expect(parseDesign(extra).customParts?.map((s) => s.id)).toEqual([SENSOR_ID]);
    const none = raw({ ...newDesign(), customParts: [sensor()] });
    expect("customParts" in parseDesign(none)).toBe(false);
  });

  it("drops a price for an own part it no longer places, and keeps one it does", () => {
    const { d } = withSensor();
    const priced = setPrice(d, SENSOR_ID, "4.5").design;
    const back = parseDesign(raw({ ...priced, prices: { ...priced.prices, [MOTOR_ID]: 9 } }));
    expect(back.prices).toEqual({ [SENSOR_ID]: 4.5 });
  });

  it("is unknown-part when it places an own part it doesn't carry, even if this device's library has it", () => {
    const { d } = withSensor();
    const { customParts: _, ...without } = d;
    useLibrary(sensor());
    expect(damaged(raw(without as Design))).toBe("unknown-part");
  });

  it("opens old designs as before: the v1 fixtures and a v2 design without the field", () => {
    const cases = (v1Designs as { cases: { design: unknown }[] }).cases;
    expect(cases.length).toBeGreaterThan(0);
    for (const { design } of cases) {
      const back = parseDesign(design);
      expect(back.schema).toBe(2);
      expect("customParts" in back).toBe(false);
    }
    const v2 = newDesign("Old");
    expect(parseDesign(raw(v2))).toEqual(v2);
  });

  const hostile: [string, (d: Record<string, unknown>, s: CustomPartSpec) => void][] = [
    ["an extra key on a definition", (d, s) => (d.customParts = [{ ...s, html: "<b>" }])],
    ["a definition with a catalog id", (d, s) => (d.customParts = [{ ...s, id: "arduino-uno-r3" }])],
    ["a definition with an id outside the own-part form", (d, s) => (d.customParts = [{ ...s, id: "my-part" }])],
    ["an over-long label", (d, s) => (d.customParts = [{ ...s, pins: [{ ...s.pins[0], label: "x".repeat(200) }, ...s.pins.slice(1)] }])],
    ["500 pins", (d, s) => (d.customParts = [{ ...s, pins: Array.from({ length: 500 }, (_, i) => ({ id: `p${i + 1}`, label: `P${i}`, kind: "ground" })) }])],
    ["a negative voltage", (d, s) => (d.customParts = [{ ...s, pins: [{ ...s.pins[0], maxV: -1 }, ...s.pins.slice(1)] }])],
    ["min above max", (d, s) => (d.customParts = [{ ...s, pins: [{ ...s.pins[0], minV: 9, maxV: 3 }, ...s.pins.slice(1)] }])],
    ["duplicate pin ids", (d, s) => (d.customParts = [{ ...s, pins: [s.pins[0], { ...s.pins[1], id: "p1" }, s.pins[2]] }])],
    ["two definitions with one id", (d, s) => (d.customParts = [s, { ...s, name: "Twin" }])],
    ["a __proto__ key", (d, s) => (d.customParts = [JSON.parse(JSON.stringify(s).replace("{", '{"__proto__":{"admin":true},'))])],
    ["definitions that aren't a list", (d) => (d.customParts = { [SENSOR_ID]: sensor() })],
    [`${CUSTOM_PARTS_PER_DESIGN + 1} definitions`, (d, s) => (d.customParts = Array.from({ length: CUSTOM_PARTS_PER_DESIGN + 1 }, (_, i) => ({ ...s, id: `custom-00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}` })))],
  ];
  for (const [what, change] of hostile)
    it(`is refused as damaged with ${what}`, () => {
      const { d } = withSensor();
      const x = raw(d);
      change(x, sensor());
      expect(damaged(x)).toBe("design-damaged");
      expect(({} as Record<string, unknown>).admin).toBeUndefined();
    });

  it("accepts exactly the cap of definitions", () => {
    useLibrary();
    let d = newDesign();
    const specs = Array.from({ length: CUSTOM_PARTS_PER_DESIGN }, (_, i) => ({ ...sensor(), id: `custom-00000000-0000-4000-8000-${String(i + 100).padStart(12, "0")}` }));
    useLibrary(...specs);
    for (const s of specs) d = addPart(d, s.id, { x: 0, y: 0 }).design;
    expect(d.customParts).toHaveLength(CUSTOM_PARTS_PER_DESIGN);
    resetCustomParts();
    expect(parseDesign(raw(d)).customParts).toHaveLength(CUSTOM_PARTS_PER_DESIGN);
  });

  it("refuses a wire to a pin the carried definition doesn't have", () => {
    const { d, probe } = withSensor();
    const x = raw(d);
    (x.wires as Design["wires"]).push({ id: "w-x", a: { part: probe, pin: "p9" }, b: { part: d.parts[0].id, pin: "d2" } });
    expect(damaged(x)).toBe("design-damaged");
  });
});

describe("the commands", () => {
  it("place the copy once, however many of the part are placed, and keep it for a duplicate", () => {
    const { d, probe } = withSensor();
    const two = addPart(d, SENSOR_ID, { x: 0, y: 200 }).design;
    expect(two.customParts).toHaveLength(1);
    const three = duplicatePart(two, probe).design;
    expect(three.customParts).toHaveLength(1);
    expect(three.parts.filter((p) => p.type === SENSOR_ID).map((p) => p.name)).toEqual(["Soil probe", "Soil probe 2", "Soil probe 3"]);
  });

  it("drop the copy with the last of the part, and leave no empty list", () => {
    const { d, probe } = withSensor();
    const two = addPart(d, SENSOR_ID, { x: 0, y: 200 });
    const one = deletePart(two.design, probe);
    expect(one.customParts).toHaveLength(1);
    const none = deletePart(one, two.partId!);
    expect("customParts" in none).toBe(false);
  });

  it("refuse a new own part past the cap with ownLimit, and still add one the design already carries", () => {
    const specs = Array.from({ length: CUSTOM_PARTS_PER_DESIGN + 1 }, (_, i) => ({ ...sensor(), id: `custom-00000000-0000-4000-8000-${String(i + 100).padStart(12, "0")}` }));
    useLibrary(...specs);
    let d = newDesign();
    for (const s of specs.slice(0, -1)) d = addPart(d, s.id, { x: 0, y: 0 }).design;
    const over = addPart(d, specs.at(-1)!.id, { x: 0, y: 0 });
    expect(over).toEqual({ design: d, partId: null, ownLimit: true });
    expect(addPart(d, specs[0].id, { x: 0, y: 0 }).partId).not.toBeNull();
  });

  it("use the design's copy, not the library's, for a part the design already carries", () => {
    const { d } = withSensor();
    useLibrary({ ...sensor(), name: "Soil probe v2", pins: sensor().pins.slice(0, 2) });
    setDesignCustomParts(d.customParts);
    const more = addPart(d, SENSOR_ID, { x: 0, y: 0 }).design;
    expect(more.customParts![0].name).toBe("Soil probe");
    expect(more.parts.at(-1)!.name).toBe("Soil probe 2");
  });

  it("updateCustomPart replaces the copy, drops wires on removed pins, and renames parts that had the old name", () => {
    const { d, probe } = withSensor();
    const two = addPart(d, SENSOR_ID, { x: 0, y: 200 }).design;
    const renamed = two;
    const edited: CustomPartSpec = { ...sensor(), name: "Moisture probe", pins: sensor().pins.slice(0, 2) };
    const next = updateCustomPart(renamed, edited);
    expect(next.customParts).toEqual([edited]);
    expect(next.parts.filter((p) => p.type === SENSOR_ID).map((p) => p.name)).toEqual(["Moisture probe", "Moisture probe 2"]);
    expect(next.wires.map((w) => (w.a.part === probe ? w.a.pin : w.b.pin)).sort()).toEqual(["p1", "p2"]);
    // A name the maker gave the placed part stays.
    const own = { ...two, parts: two.parts.map((p) => (p.id === probe ? { ...p, name: "Bed 1" } : p)) };
    expect(updateCustomPart(own, edited).parts.find((p) => p.id === probe)!.name).toBe("Bed 1");
  });

  it("updateCustomPart leaves a design alone that doesn't carry the part, or carries this version", () => {
    const { d } = withSensor();
    expect(updateCustomPart(d, i2c())).toBe(d);
    expect(updateCustomPart(d, sensor())).toBe(d);
  });
});

describe("a share link with own parts", () => {
  it("fits a design with several own parts with plenty of room", async () => {
    // Five own parts of 40 pins each, every figure filled in, on an Uno: far more than a maker would type.
    const big = (n: number): CustomPartSpec => ({
      id: `custom-00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
      name: `Big module number ${n} with a long name`.slice(0, 60),
      category: "Helpers",
      description: "D".repeat(200),
      pins: Array.from({ length: 40 }, (_, i) => ({ id: `p${i + 1}`, label: `PIN_${String(i).padStart(3, "0")}xx`, kind: "power-in" as const, required: true, minV: 1.234, maxV: 5.678, peakMa: 123.45, typicalMa: 67.89 })),
    });
    const specs = [1, 2, 3, 4, 5].map(big);
    useLibrary(...specs);
    let d = addPart(newDesign(), "arduino-uno-r3", { x: 0, y: 0 }).design;
    for (const s of specs) d = addPart(d, s.id, { x: 0, y: 0 }).design;
    const link = await encodeShare(d, "https://vizio.example/");
    const payload = link.slice(link.indexOf("#d=") + 3);
    expect(payload.length).toBeLessThan(MAX_PAYLOAD_CHARS / 10);
    resetCustomParts();
    expect((await decodeShare(payload)).customParts).toEqual(specs);
  });

  it("at the cap of own parts, every one with 40 pins and every text field full, still opens", async () => {
    // The worst a design can carry: incompressible text in every field.
    let seed = 1;
    const noise = (n: number) =>
      Array.from({ length: n }, () => {
        seed = (seed * 48271) % 2147483647;
        return "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789"[seed % 57];
      }).join("");
    const specs = Array.from({ length: CUSTOM_PARTS_PER_DESIGN }, (_, n): CustomPartSpec => ({
      id: `custom-00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
      name: noise(60),
      category: "Helpers",
      description: noise(200),
      pins: Array.from({ length: 40 }, (_, i) => ({ id: `p${i + 1}`, label: noise(16), kind: "power-in" as const, required: true, minV: 1.234, maxV: 5.678, peakMa: 123.45, typicalMa: 67.89 })),
    }));
    useLibrary(...specs);
    let d = newDesign();
    for (const s of specs) d = addPart(d, s.id, { x: 0, y: 0 }).design;
    const link = await encodeShare(d, "https://vizio.example/");
    const payload = link.slice(link.indexOf("#d=") + 3);
    expect(payload.length).toBeLessThan(MAX_PAYLOAD_CHARS);
    resetCustomParts();
    expect((await decodeShare(payload)).customParts).toHaveLength(CUSTOM_PARTS_PER_DESIGN);
  });
});

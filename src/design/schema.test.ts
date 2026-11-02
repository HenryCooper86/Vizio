import { describe, expect, it } from "vitest";
import { addPart, addWire } from "./commands";
import { newDesign, parseDesign } from "./schema";

function sample() {
  const u = addPart(newDesign("Rover"), "arduino-uno-r3", { x: 0, y: 0 });
  const m = addPart(u.design, "tt-gear-motor", { x: 5, y: 5 });
  const w = addWire(m.design, { part: u.partId, pin: "d9" }, { part: m.partId, pin: "m1" });
  return w.design;
}
const clone = () => JSON.parse(JSON.stringify(sample()));

describe("parseDesign", () => {
  it("round-trips a design", () => {
    const d = sample();
    expect(parseDesign(JSON.parse(JSON.stringify(d)))).toEqual(d);
  });

  it("rejects bad input", () => {
    const unknownType = clone(); unknownType.parts[0].type = "warp-core";
    const badPin = clone(); badPin.wires[0].b.pin = "zzz";
    const dupPart = clone(); dupPart.parts[1].id = dupPart.parts[0].id;
    const dupWire = clone(); dupWire.wires.push({ ...dupWire.wires[0] });
    const v2 = clone(); v2.schema = 2;
    const inf = clone(); inf.parts[0].x = null; // JSON turns Infinity into null
    const nan = clone(); nan.parts[0].x = Infinity;
    for (const bad of [unknownType, badPin, dupPart, dupWire, v2, inf, nan, null, "x", 5]) {
      expect(() => parseDesign(bad)).toThrow(/\S/);
    }
    expect(() => parseDesign(v2)).toThrow(
      "This design file is damaged or from a newer version of Vizio.",
    );
  });

  it("caps long names and drops unknown settings", () => {
    const d = clone();
    d.name = "n".repeat(500);
    d.parts[0].name = "p".repeat(500);
    d.parts[0].settings = { usb: true, evil: 1, __proto__x: 2 };
    const out = parseDesign(d);
    expect(out.name).toHaveLength(60);
    expect(out.parts[0].name).toHaveLength(60);
    expect(out.parts[0].settings).toEqual({ usb: true });
  });
});

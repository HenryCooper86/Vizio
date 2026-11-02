import { describe, expect, it } from "vitest";
import { addPart, addWire } from "./commands";
import { newDesign, parseDesign } from "./schema";

function sample() {
  const u = addPart(newDesign("Rover"), "arduino-uno-r3", { x: 0, y: 0 });
  const m = addPart(u.design, "tt-gear-motor", { x: 5, y: 5 });
  const w = addWire(m.design, { part: u.partId!, pin: "d9" }, { part: m.partId!, pin: "m1" });
  return w.design;
}
const clone = () => JSON.parse(JSON.stringify(sample()));

describe("parseDesign", () => {
  it("round-trips a design", () => {
    const d = sample();
    expect(parseDesign(JSON.parse(JSON.stringify(d)))).toEqual(d);
  });

  const cases: [string, (d: any) => unknown][] = [
    ["unknown part type", (d) => { d.parts[0].type = "warp-core"; return d; }],
    ["wire to an unknown pin", (d) => { d.wires[0].b.pin = "zzz"; return d; }],
    ["duplicate part ids", (d) => { d.parts[1].id = d.parts[0].id; return d; }],
    ["duplicate wire ids", (d) => { d.wires.push({ ...d.wires[0] }); return d; }],
    ["schema 2", (d) => { d.schema = 2; return d; }],
    ["non-finite x (null)", (d) => { d.parts[0].x = null; return d; }],
    ["null input", () => null],
    ["string input", () => "x"],
  ];
  it.each(cases)("rejects %s", (_n, mutate) => {
    expect(() => parseDesign(mutate(clone()))).toThrow(/\S/);
  });
  it("rejects with a friendly message", () => {
    const v2 = clone(); v2.schema = 2;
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

  // I10: lower caps, and wires that do nothing are dropped on load.
  it("caps a design at 200 parts and 600 wires", () => {
    const many = (n: number) => {
      let d = newDesign("Big");
      for (let i = 0; i < Math.min(n, 2); i++) d = addPart(d, "sg90", { x: i, y: 0 }).design;
      // addPart stops at the cap, so copy parts past it by hand.
      const parts = Array.from({ length: n }, (_, i) => ({ ...d.parts[i % d.parts.length], id: `p${i}` }));
      return JSON.parse(JSON.stringify({ ...d, parts }));
    };
    expect(parseDesign(many(200)).parts).toHaveLength(200);
    expect(() => parseDesign(many(201))).toThrow(/damaged/);
    const d = many(2);
    const [a, b] = d.parts;
    d.wires = Array.from({ length: 601 }, (_, i) => ({
      id: `w${i}`,
      a: { part: a.id, pin: "signal" },
      b: { part: b.id, pin: "signal" },
    }));
    expect(() => parseDesign(d)).toThrow(/damaged/);
  });

  it("drops self-wires and duplicate pin pairs", () => {
    const d = clone();
    const w = d.wires[0];
    d.wires.push({ id: "self", a: { ...w.a }, b: { ...w.a } });
    d.wires.push({ id: "dup", a: { ...w.a }, b: { ...w.b } });
    d.wires.push({ id: "flip", a: { ...w.b }, b: { ...w.a } });
    expect(parseDesign(d).wires.map((x) => x.id)).toEqual([w.id]);
  });
});


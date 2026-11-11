import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addPart, addWire } from "./commands";
import { newDesign, parseDesign } from "./schema";
import { installTestPorts, removeTestPorts } from "../checks/testing";
import { MAX_CABLES } from "./types";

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
    ["schema 3", (d) => { d.schema = 3; return d; }],
    ["non-finite x (null)", (d) => { d.parts[0].x = null; return d; }],
    ["non-finite x (Infinity)", (d) => { d.parts[0].x = Infinity; return d; }],
    ["a bare number as the root", () => 5],
    ["null input", () => null],
    ["string input", () => "x"],
  ];
  it.each(cases)("rejects %s", (_n, mutate) => {
    expect(() => parseDesign(mutate(clone()))).toThrow(/\S/);
  });
  it("rejects with a friendly message", () => {
    const v2 = clone(); v2.schema = 3;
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

  // A22: a known setting with a value of the wrong type or range resets to its default.
  it("resets a known setting with a bad value to its default", () => {
    const d = clone();
    d.parts[0].settings = { usb: "yes" };
    d.parts.push({ id: "buck", type: "lm2596", name: "Buck", x: 9, y: 9, settings: { outVolts: 99 } });
    const out = parseDesign(d);
    expect(out.parts[0].settings).toEqual({ usb: true });
    expect(out.parts[2].settings).toEqual({ outVolts: 5 });
  });

  it("a design saved before capacityMah opens with the default", () => {
    const d = clone();
    d.parts.push({ id: "bat", type: "aa-pack-6", name: "Battery", x: 9, y: 9, settings: { cells: "alkaline" } });
    const out = parseDesign(d);
    expect(out.parts[2].settings.capacityMah).toBe(1700);
  });

  it("an out-of-range capacityMah falls back to the default", () => {
    const d = clone();
    d.parts.push({ id: "bat", type: "aa-pack-6", name: "Battery", x: 9, y: 9, settings: { cells: "alkaline", capacityMah: 999999 } });
    const out = parseDesign(d);
    expect(out.parts[2].settings.capacityMah).toBe(1700);
  });

  // B22: prices keep part ids and cable type ids, and drop anything else.
  it("keeps prices for cable type ids and drops unknown ones", () => {
    const d = clone();
    d.prices = { "pi-5-camera-cable": 2, "warp-core": 9 };
    expect(parseDesign(d).prices).toEqual({ "pi-5-camera-cable": 2 });
  });

  it("opens a design without pricesCny and drops bad yuan overrides", () => {
    expect(parseDesign(clone()).pricesCny ?? {}).toEqual({});
    const d = clone();
    d.pricesCny = { l298n: 85, sg90: -1, "tt-gear-motor": "NaN", "hc-sr04": 1e9, "warp-core": 9 };
    expect(parseDesign(d).pricesCny).toEqual({ l298n: 85 });
    const frac = clone();
    frac.pricesCny = { l298n: 85.5 };
    expect(parseDesign(frac).pricesCny ?? {}).toEqual({});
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

describe("cables", () => {
  beforeAll(installTestPorts);
  afterAll(removeTestPorts);

  const cabled = () => {
    const a = addPart(newDesign("C"), "test-supply", { x: 0, y: 0 });
    const b = addPart(a.design, "test-load", { x: 9, y: 0 });
    const c = addPart(b.design, "test-load", { x: 18, y: 0 });
    const d = JSON.parse(JSON.stringify(c.design));
    d.cables = [{ id: "k1", a: { part: a.partId, port: "usb" }, b: { part: b.partId, port: "usb" } }];
    return { d, s: a.partId!, l1: b.partId!, l2: c.partId! };
  };

  it("opens a version-1 design unchanged, with no cables", () => {
    const v1 = clone();
    v1.schema = 1;
    delete v1.cables;
    const out = parseDesign(v1);
    expect(out.schema).toBe(2);
    expect(out.cables).toEqual([]);
    const { schema: _s, cables: _c, ...rest } = out;
    const { schema: _s1, ...want } = v1;
    expect(rest).toEqual(want);
  });

  it("round-trips cables", () => {
    const { d } = cabled();
    expect(parseDesign(JSON.parse(JSON.stringify(d)))).toEqual(d);
    expect(parseDesign(d).cables).toHaveLength(1);
  });

  const bad: [string, (x: ReturnType<typeof cabled>) => void][] = [
    ["duplicate cable ids", ({ d }) => {
      // Fresh ports on a new hub, so only the repeated id is wrong.
      d.parts.push({ id: "h", type: "test-hub", name: "Hub", x: 0, y: 0, settings: {} });
      d.cables.push({ id: "k1", a: { part: "h", port: "a" }, b: { part: "h", port: "b" } });
    }],
    ["a cable id equal to a wire id", ({ d }) => { d.wires = [{ id: "k1", a: { part: d.parts[0].id, pin: "out" }, b: { part: d.parts[1].id, pin: "gnd" } }]; }],
    ["a cable to an unknown part", ({ d }) => { d.cables[0].b.part = "nope"; }],
    ["a cable to an unknown port", ({ d }) => { d.cables[0].b.port = "nope"; }],
    ["both ends on the same port", ({ d }) => { d.cables[0].b = { ...d.cables[0].a }; }],
    ["two cables on one port", ({ d, s, l2 }) => d.cables.push({ id: "k2", a: { part: s, port: "usb" }, b: { part: l2, port: "usb" } })],
    ["a wire to a port line pin", ({ d }) => { d.wires = [{ id: "w1", a: { part: d.parts[0].id, pin: "out" }, b: { part: d.parts[1].id, pin: "usb-vbus" } }]; }],
    ["a bad cable shape", ({ d }) => { d.cables[0].a = { part: d.parts[0].id, pin: "usb" }; }],
  ];
  it.each(bad)("rejects %s", (_n, mutate) => {
    const x = cabled();
    mutate(x);
    expect(() => parseDesign(x.d)).toThrow(/damaged/);
  });

  it("loads exactly MAX_CABLES and rejects one more", () => {
    // Each hub has 4 ports; hubs pair up, and a pair's four cables each join the same port on both.
    const hubs = 2 * Math.ceil((MAX_CABLES + 1) / 4);
    const cable = (i: number) => {
      const pair = Math.floor(i / 4), port = "abcd"[i % 4];
      return { id: `k${i}`, a: { part: `h${2 * pair}`, port }, b: { part: `h${2 * pair + 1}`, port } };
    };
    const big = (n: number) => ({
      ...newDesign("Hubs"),
      parts: Array.from({ length: hubs }, (_, i) => ({ id: `h${i}`, type: "test-hub", name: "Hub", x: i, y: 0, settings: {} })),
      cables: Array.from({ length: n }, (_, i) => cable(i)),
    });
    expect(hubs).toBeLessThanOrEqual(200);
    expect(parseDesign(JSON.parse(JSON.stringify(big(MAX_CABLES)))).cables).toHaveLength(MAX_CABLES);
    expect(() => parseDesign(JSON.parse(JSON.stringify(big(MAX_CABLES + 1))))).toThrow(/damaged/);
  });
});

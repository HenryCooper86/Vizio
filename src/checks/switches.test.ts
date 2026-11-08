import { describe, expect, it } from "vitest";
import { getPart } from "../parts/catalog";
import type { Figure, PinDef } from "../parts/types";
import { farContacts, resolveMinHigh, switchPairs } from "./switches";

const button = getPart("push-button-6mm")!;
const relay = getPart("relay-module-5v-1ch")!;

const SRC = "https://example.com/datasheet.pdf";
const input = (minHigh?: PinDef["minHigh"]): PinDef => ({
  id: "in",
  label: "IN",
  kind: "input",
  group: "control",
  side: "left",
  ...(minHigh ? { minHigh } : {}),
});

describe("switchPairs", () => {
  it("gives a part's switches, or none", () => {
    expect(switchPairs(button)).toEqual([
      { a: "p1", b: "p3", when: "pressed" },
    ]);
    expect(switchPairs(getPart("arduino-uno-r3")!)).toEqual([]);
  });
});

describe("farContacts", () => {
  it("a button leg reaches both legs of the other side", () => {
    expect(farContacts(button, "p1")).toEqual(["p3", "p4"]);
    expect(farContacts(button, "p2")).toEqual(["p3", "p4"]);
    expect(farContacts(button, "p3")).toEqual(["p1", "p2"]);
    expect(farContacts(button, "p4")).toEqual(["p1", "p2"]);
  });

  it("the relay's COM reaches NO and NC, and NO and NC reach only COM", () => {
    expect(farContacts(relay, "com")).toEqual(["no", "nc"]);
    expect(farContacts(relay, "no")).toEqual(["com"]);
    expect(farContacts(relay, "nc")).toEqual(["com"]);
  });

  it("a pin that is no switch's contact reaches nothing", () => {
    expect(farContacts(relay, "in")).toEqual([]);
    expect(farContacts(getPart("arduino-uno-r3")!, "d2")).toEqual([]);
  });
});

describe("resolveMinHigh", () => {
  it("a fraction of the pin's own level", () => {
    const ofLevel: Figure = { value: 0.7, source: SRC };
    expect(resolveMinHigh(input({ ofLevel }), 5)).toEqual({
      volts: 3.5,
      estimate: false,
    });
    expect(resolveMinHigh(input({ ofLevel }), undefined)).toBeNull();
    expect(
      resolveMinHigh(input({ ofLevel: { ...ofLevel, estimate: true } }), 5),
    ).toEqual({ volts: 3.5, estimate: true });
  });

  it("a figure in volts, whatever the level", () => {
    expect(
      resolveMinHigh(input({ value: 2.3, source: SRC }), undefined),
    ).toEqual({
      volts: 2.3,
      estimate: false,
    });
    expect(
      resolveMinHigh(input({ value: 2, source: SRC, estimate: true }), 5),
    ).toEqual({ volts: 2, estimate: true });
  });

  it("none on a pin without the field", () => {
    expect(resolveMinHigh(input(), 5)).toBeNull();
  });

  it("the catalog's A4988 STEP needs 3.5 V with VDD on 5 V", () => {
    const step = (getPart("a4988")!.pins as PinDef[]).find(
      (p) => p.id === "step",
    )!;
    expect(resolveMinHigh(step, 5)).toEqual({ volts: 3.5, estimate: false });
  });
});

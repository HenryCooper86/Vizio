// Rule 11 (switch-same-side) and the `contact` pin kind.

import { describe, expect, it } from "vitest";
import { CATALOG } from "../parts/catalog";
import { resolvePins } from "../parts/types";
import { partsList } from "../tables/partsList";
import { wireFlow } from "./flow";
import { runChecks } from "./index";
import { builder } from "./testing";

const rules = (d: Parameters<typeof runChecks>[0]) => runChecks(d).map((w) => w.rule);

/** An Uno and a button; wires are [Uno pin, button pin]. */
function unoButton(...wires: [string, string][]) {
  const b = builder();
  const uno = b.add("arduino-uno-r3");
  const btn = b.add("push-button-6mm");
  const ids = wires.map(([u, p]) => b.wire([uno, u], [btn, p]));
  return { b, uno, btn, ids };
}

describe("switch-same-side", () => {
  it("D2 on leg 1 and GND on leg 2: only switch-same-side", () => {
    const { b } = unoButton(["d2", "p1"], ["gnd1", "p2"]);
    expect(rules(b.design)).toEqual(["switch-same-side"]);
  });

  it("5V on leg 1 and GND on leg 2: only switch-same-side (it pre-empts the supply-to-ground short)", () => {
    const { b, ids } = unoButton(["5v", "p1"], ["gnd1", "p2"]);
    const found = runChecks(b.design);
    expect(found.map((w) => w.rule)).toEqual(["switch-same-side"]);
    expect(found[0].wires).toEqual(expect.arrayContaining(ids));
  });

  it("the other pair works the same way", () => {
    const { b } = unoButton(["d2", "p3"], ["gnd1", "p4"]);
    expect(rules(b.design)).toEqual(["switch-same-side"]);
  });

  it("names the part and legs, and points at the other side", () => {
    const { b, btn } = unoButton(["d2", "p1"], ["gnd1", "p2"]);
    const [w] = runChecks(b.design);
    expect(w.severity).toBe("problem");
    expect(w.what).toBe(
      "Both wires on Push button (6x6 mm) go to legs that are always joined (1 and 2), so pressing it changes nothing.",
    );
    expect(w.fix).toBe("Move one wire to a leg on the other side (3 or 4).");
    expect(w.parts).toContain(btn);
    expect(w.id).toBe(`switch-same-side:${btn}`);
  });

  it("fires once per part, not once per pair of wires", () => {
    const { b } = unoButton(["d2", "p1"], ["gnd1", "p2"]);
    expect(runChecks(b.design).filter((w) => w.rule === "switch-same-side")).toHaveLength(1);
  });

  it("D2 on leg 1 and GND on leg 3: quiet", () => {
    const { b } = unoButton(["d2", "p1"], ["gnd1", "p3"]);
    expect(runChecks(b.design)).toEqual([]);
  });

  it("one wire: quiet", () => {
    const { b } = unoButton(["d2", "p1"]);
    expect(runChecks(b.design)).toEqual([]);
  });

  it("a clean button (D2 to leg 1, GND to leg 3) gives no warnings", () => {
    const { b } = unoButton(["d2", "p1"], ["gnd1", "p3"]);
    expect(runChecks(b.design)).toEqual([]);
  });

  it("a button placed and not wired raises nothing", () => {
    const b = builder();
    b.add("push-button-6mm");
    expect(runChecks(b.design)).toEqual([]);
  });

  it("wires on both sides plus a second wire on one side: quiet", () => {
    const { b } = unoButton(["d2", "p1"], ["gnd1", "p3"], ["d3", "p2"]);
    expect(rules(b.design)).not.toContain("switch-same-side");
  });

  it("two buttons: only the wrongly wired one is named", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const good = b.add("push-button-6mm");
    const bad = b.add("push-button-6mm");
    b.wire([uno, "d2"], [good, "p1"]);
    b.wire([uno, "gnd1"], [good, "p3"]);
    b.wire([uno, "d3"], [bad, "p1"]);
    b.wire([uno, "gnd2"], [bad, "p2"]);
    const found = runChecks(b.design);
    expect(found.map((w) => w.parts)).toEqual([[bad]]);
  });

  it("another mistake on the net through the button's tie group is left to rule 11", () => {
    // A 5V pin on leg 1 and a 3.3 V pin on leg 2 join two supplies through the button.
    const { b } = unoButton(["5v", "p1"], ["3v3", "p2"]);
    expect(rules(b.design)).toEqual(["switch-same-side"]);
  });

  it("a separate 5V-to-GND wire is still a short, beside the button's warning", () => {
    // The button joins D2 to the ground net; the short is its own mistake.
    const { b, uno } = unoButton(["d2", "p1"], ["gnd1", "p2"]);
    const short = b.wire([uno, "5v"], [uno, "gnd2"]);
    const found = runChecks(b.design);
    expect(found.map((w) => w.rule)).toEqual(["power-wrong-place", "switch-same-side"]);
    expect(found[0].wires).toEqual([short]);
  });

  it("an MG996R on the Uno 5V is still too much current with a same-side button on D2/5V", () => {
    const { b, uno } = unoButton(["d2", "p1"], ["5v", "p2"]);
    const servo = b.add("mg996r");
    b.wire([servo, "vplus"], [uno, "5v"]);
    b.wire([servo, "gnd"], [uno, "gnd1"]);
    b.wire([servo, "signal"], [uno, "d9"]);
    const found = rules(b.design);
    expect(found).toContain("too-much-current");
    expect(found).toContain("switch-same-side");
  });

  it("an overloaded 5V rail stays reported when a same-side button adds one more load to it", () => {
    const { b, uno, btn } = unoButton(["5v", "p1"]);
    const direct = b.add("sg90");
    b.wire([direct, "vplus"], [uno, "5v"]);
    b.wire([direct, "gnd"], [uno, "gnd1"]);
    b.wire([direct, "signal"], [uno, "d9"]);
    const alone = runChecks(b.design).filter((w) => w.rule === "too-much-current");
    expect(alone).toHaveLength(1);
    const through = b.add("sg90");
    b.wire([through, "vplus"], [btn, "p2"]);
    b.wire([through, "gnd"], [uno, "gnd2"]);
    b.wire([through, "signal"], [uno, "d10"]);
    const found = runChecks(b.design);
    expect(found.map((w) => w.rule)).toContain("switch-same-side");
    // Still reported, though the second servo changed the warning's id.
    expect(found.filter((w) => w.rule === "too-much-current")).toHaveLength(1);
  });

  it("a mistake elsewhere in the design is still reported", () => {
    const { b, uno } = unoButton(["d2", "p1"], ["gnd1", "p2"]);
    const motor = b.add("tt-gear-motor");
    b.wire([motor, "m1"], [uno, "d5"]);
    expect(rules(b.design)).toContain("motor-on-pin");
    expect(rules(b.design)).toContain("switch-same-side");
  });
});

describe("the contact pin kind", () => {
  it("wireFlow leaves a net with a contact pin still", () => {
    // A supply into a leg would run one way if the net were not held still.
    const { b, ids } = unoButton(["5v", "p1"]);
    const flow = wireFlow(b.design);
    for (const id of ids) expect(flow.has(id)).toBe(false);
  });

  it("no contact pin in the catalog is required", () => {
    for (const part of CATALOG)
      for (const pin of resolvePins(part, {}).filter((p) => p.kind === "contact"))
        expect(pin.required, `${part.id} ${pin.id}`).toBeFalsy();
  });

  it("a contact is never a source, load or signal: no figures on it", () => {
    for (const part of CATALOG)
      for (const pin of resolvePins(part, {}).filter((p) => p.kind === "contact")) {
        expect(pin.volts).toBeUndefined();
        expect(pin.drawMa).toBeUndefined();
        expect(pin.logic).toBeUndefined();
      }
  });
});

describe("the button's price", () => {
  it("a fractional price shows in the parts list in dollars and yuan", () => {
    const { b } = unoButton();
    const usd = partsList(b.design, "usd");
    const row = usd.rows.find((r) => r.type === "push-button-6mm")!;
    expect(row.unit).toBe(0.1);
    const cny = partsList(b.design, "cny").rows.find((r) => r.type === "push-button-6mm")!;
    expect(cny.unit).toBe(1);
  });
});

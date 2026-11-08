// Rule 12 (switch-short): a push button or relay contact that would join a
// live supply to ground, or two different supplies, when it switches.

import { describe, expect, it } from "vitest";
import { deleteWire } from "../design/commands";
import type { Design } from "../design/types";
import { CATALOG, getPart } from "../parts/catalog";
import { resolvePins } from "../parts/types";
import { runChecks } from "./index";
import { analyzePower, buildNets } from "./nets";
import { shortsSupply } from "./rules/switchShort";
import { builder } from "./testing";
import type { RuleContext } from "./types";

function contextOf(design: Design): RuleContext {
  const nets = buildNets(design);
  return { design, nets, power: analyzePower(design, nets), lang: "en" };
}

const rules = (d: Parameters<typeof runChecks>[0]) => runChecks(d).map((w) => w.rule);
const ofRule = (d: Parameters<typeof runChecks>[0]) =>
  runChecks(d).filter((w) => w.rule === "switch-short");

/** An Uno and a button; wires are [Uno pin, button pin]. */
function unoButton(...wires: [string, string][]) {
  const b = builder();
  const uno = b.add("arduino-uno-r3");
  const btn = b.add("push-button-6mm");
  const ids = wires.map(([u, p]) => b.wire([uno, u], [btn, p]));
  return { b, uno, btn, ids };
}

/** An Uno driving a relay module from D7, powered from its 5V. */
function unoRelay() {
  const b = builder();
  const uno = b.add("arduino-uno-r3");
  const relay = b.add("relay-module-5v-1ch");
  b.wire([relay, "in"], [uno, "d7"]);
  b.wire([relay, "vcc"], [uno, "5v"]);
  b.wire([relay, "gnd"], [uno, "gnd1"]);
  return { b, uno, relay };
}

describe("switch-short fires", () => {
  it("a button across 5V and GND: exactly switch-short, on pressing", () => {
    const { b, uno, btn, ids } = unoButton(["5v", "p1"], ["gnd1", "p3"]);
    const found = runChecks(b.design);
    expect(found.map((w) => w.rule)).toEqual(["switch-short"]);
    const [w] = found;
    expect(w).toMatchObject({
      id: `switch-short:${btn}:p1,${btn}:p3`,
      severity: "problem",
      what: "Pressing Push button (6x6 mm) joins Arduino Uno R3's 5V to GND: a short.",
      why: "A short pulls the supply down: the board can reset, the wires can heat up, a regulator or USB port can be damaged, and a LiPo can catch fire.",
      fix: "Wire one side of the button to a board pin, not straight to 5V or GND.",
      parts: [btn, uno],
      estimate: false,
    });
    expect(w.what).toContain("Pressing");
    expect([...w.wires].sort()).toEqual([...ids].sort());
  });

  it("relay COM on 5V and NO on GND: exactly switch-short, when it switches on", () => {
    const { b, uno, relay } = unoRelay();
    const com = b.wire([relay, "com"], [uno, "5v"]);
    const no = b.wire([relay, "no"], [uno, "gnd2"]);
    const found = runChecks(b.design);
    expect(found.map((w) => w.rule)).toEqual(["switch-short"]);
    const [w] = found;
    expect(w.what).toBe(
      "When 5 V relay module (1 channel) switches on, its COM joins NO and wires Arduino Uno R3's 5V straight to GND.",
    );
    expect(w.what).toContain("switches on");
    expect(w.fix).toBe(
      "A relay's COM and NO switch a load: put the load (motor, lamp) between NO and GND, not a bare wire.",
    );
    expect(w.id).toBe(`switch-short:${relay}:com,${relay}:no`);
    expect(w.parts).toEqual([relay, uno]);
    expect([...w.wires].sort()).toEqual([com, no].sort());
    // Chinese: term then label (GLOSSARY.md), and 与…接通 so 常开端 isn't read as 通常.
    const [zh] = runChecks(b.design, "zh");
    expect(zh.what).toBe(
      "5 V relay module (1 channel) 吸合时，公共端 COM 会与常开端 NO 接通，把 Arduino Uno R3 的 5V 直接接到 GND（地）。",
    );
    expect(zh.fix).toBe(
      "继电器的公共端 COM 和常开端 NO 用来切换负载：把负载（电机、灯）接在常开端 NO 和 GND（地）之间，而不是只接一条导线。",
    );
  });

  it("relay COM on 5V and NC on GND: shorted while the relay is off", () => {
    const { b, uno, relay } = unoRelay();
    b.wire([relay, "com"], [uno, "5v"]);
    b.wire([relay, "nc"], [uno, "gnd2"]);
    const found = runChecks(b.design);
    expect(found.map((w) => w.rule)).toEqual(["switch-short"]);
    expect(found[0].what).toBe(
      "While 5 V relay module (1 channel) is off, COM is joined to NC, so Arduino Uno R3's 5V is shorted to GND for as long as the relay stays off.",
    );
    expect(found[0].what).toContain("off");
    expect(found[0].fix).toContain("between NC and GND");
    const [zh] = runChecks(b.design, "zh");
    expect(zh.fix).toBe(
      "继电器的公共端 COM 和常闭端 NC 用来切换负载：把负载（电机、灯）接在常闭端 NC 和 GND（地）之间，而不是只接一条导线。",
    );
  });

  it("a battery pack across a relay's COM and NC, no board: the copy never waits for a board", () => {
    // The 12 V supply has only a DC plug, which takes no wire.
    for (const pack of ["lipo-2s", "aa-pack-4", "aa-pack-6"]) {
      const b = builder();
      const bat = b.add(pack);
      const relay = b.add("relay-module-5v-1ch");
      const plus = resolvePins(getPart(pack)!, {});
      const out = plus.find((p) => p.kind === "power-out" && !p.port)!;
      const gnd = plus.find((p) => p.kind === "ground" && !p.port)!;
      b.wire([relay, "com"], [bat, out.id]);
      b.wire([relay, "nc"], [bat, gnd.id]);
      for (const lang of ["en", "zh"] as const) {
        const found = runChecks(b.design, lang).filter((w) => w.rule === "switch-short");
        expect(found, `${pack} ${lang}`).toHaveLength(1);
        expect(found[0].what, `${pack} ${lang}`).not.toMatch(/board|主板|一通电/);
      }
      const [w] = runChecks(b.design).filter((x) => x.rule === "switch-short");
      expect(w.what).toContain("for as long as the relay stays off");
      expect(w.why).toContain("a LiPo can catch fire");
    }
  });

  it("a button across 5V and 3.3V: two supplies tied together on pressing", () => {
    const { b, uno, btn } = unoButton(["5v", "p1"], ["3v3", "p3"]);
    const found = runChecks(b.design);
    expect(found.map((w) => w.rule)).toEqual(["switch-short"]);
    expect(found[0]).toMatchObject({
      what: "Pressing Push button (6x6 mm) joins Arduino Uno R3's 5V to Arduino Uno R3's 3.3V: two supplies tied together.",
      fix: "Wire one side of the button to a board pin, not straight to 5V or 3.3V.",
      parts: [btn, uno],
    });
  });

  it("the ground can be on either side", () => {
    const { b } = unoButton(["gnd1", "p2"], ["5v", "p4"]);
    expect(rules(b.design)).toEqual(["switch-short"]);
  });
});

describe("switch-short defers to power-wrong-place", () => {
  it("D2 and GND on legs 1 and 2, 5V on leg 3: switch-short, with INPUT_PULLUP", () => {
    const { b } = unoButton(["d2", "p1"], ["gnd1", "p2"], ["5v", "p3"]);
    const found = runChecks(b.design);
    expect(found.map((w) => w.rule)).toEqual(["switch-short"]);
    expect(found[0].fix).toBe(
      "Take GND off leg 2, and wire leg 3 to GND instead of 5V. Then set D2 to INPUT_PULLUP.",
    );
    expect(found[0].fix).toContain("INPUT_PULLUP");
  });

  it("D2 and 5V on legs 1 and 2, GND on leg 3: only power-wrong-place", () => {
    const { b } = unoButton(["d2", "p1"], ["5v", "p2"], ["gnd1", "p3"]);
    expect(rules(b.design)).toEqual(["power-wrong-place"]);
  });

  it("a separate 5V-to-GND wire: power-wrong-place, and no switch-short", () => {
    const { b, uno } = unoButton(["5v", "p1"], ["gnd1", "p3"]);
    b.wire([uno, "5v"], [uno, "gnd2"]);
    expect(rules(b.design)).toEqual(["power-wrong-place"]);
  });

  it("too high a supply on the supply side: power-wrong-place first", () => {
    // A 2S LiPo straight into the Uno's 5V is power-wrong-place's; the
    // button from that net to GND waits until it is fixed.
    const b = builder();
    const uno = b.add("arduino-uno-r3", { usb: false });
    const bat = b.add("lipo-2s");
    const btn = b.add("push-button-6mm");
    b.wire([bat, "plus"], [uno, "5v"]);
    b.wire([bat, "minus"], [uno, "gnd1"]);
    b.wire([uno, "5v"], [btn, "p1"]);
    b.wire([uno, "gnd2"], [btn, "p3"]);
    const found = rules(b.design);
    expect(found).toContain("power-wrong-place");
    expect(found).not.toContain("switch-short");
  });
});

describe("switch-short stays quiet", () => {
  it("an unpowered Uno", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3", { usb: false });
    const btn = b.add("push-button-6mm");
    b.wire([uno, "5v"], [btn, "p1"]);
    b.wire([uno, "gnd1"], [btn, "p3"]);
    expect(rules(b.design)).not.toContain("switch-short");
  });

  it("a button between two packs in series (one pack's + to the other's −)", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3", { usb: false });
    const a = b.add("aa-pack-6");
    const c = b.add("aa-pack-6");
    const btn = b.add("push-button-6mm");
    b.wire([a, "plus"], [btn, "p1"]);
    b.wire([btn, "p3"], [c, "minus"]);
    b.wire([c, "plus"], [uno, "vin"]);
    b.wire([a, "minus"], [uno, "gnd1"]);
    expect(rules(b.design)).not.toContain("switch-short");
  });

  it("two buttons in series between 5V and GND", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const one = b.add("push-button-6mm");
    const two = b.add("push-button-6mm");
    b.wire([uno, "5v"], [one, "p1"]);
    b.wire([one, "p3"], [two, "p1"]);
    b.wire([two, "p3"], [uno, "gnd1"]);
    expect(rules(b.design)).not.toContain("switch-short");
  });

  it("relay COM on 5V with NO on a motor", () => {
    const { b, uno, relay } = unoRelay();
    const motor = b.add("tt-gear-motor");
    b.wire([relay, "com"], [uno, "5v"]);
    b.wire([relay, "no"], [motor, "m1"]);
    b.wire([motor, "m2"], [uno, "gnd2"]);
    expect(rules(b.design)).not.toContain("switch-short");
  });

  it("only COM wired", () => {
    const { b, uno, relay } = unoRelay();
    b.wire([relay, "com"], [uno, "5v"]);
    expect(runChecks(b.design)).toEqual([]);
  });

  it("D2 on one side and GND on the other: the usual button", () => {
    const { b } = unoButton(["d2", "p1"], ["gnd1", "p3"]);
    expect(runChecks(b.design)).toEqual([]);
  });

  it("5V on one side and D2 on the other", () => {
    const { b } = unoButton(["5v", "p1"], ["d2", "p3"]);
    expect(rules(b.design)).not.toContain("switch-short");
  });
});

describe("switch-short counts", () => {
  it("two buttons in parallel across 5V and GND: two warnings", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    for (const n of [1, 2]) {
      const btn = b.add("push-button-6mm");
      b.wire([uno, "5v"], [btn, "p1"]);
      b.wire([uno, n === 1 ? "gnd1" : "gnd2"], [btn, "p3"]);
    }
    const found = ofRule(b.design);
    expect(found).toHaveLength(2);
    expect(new Set(found.map((w) => w.parts[0])).size).toBe(2);
  });

  it("a relay shorting through both NO and NC: one warning", () => {
    const { b, uno } = unoRelay();
    const relay = b.design.parts.find((p) => p.type === "relay-module-5v-1ch")!.id;
    b.wire([relay, "com"], [uno, "5v"]);
    b.wire([relay, "no"], [uno, "gnd2"]);
    b.wire([relay, "nc"], [uno, "gnd3"]);
    expect(rules(b.design)).toEqual(["switch-short"]);
  });
});

describe("switch-short and rule 11's rerun", () => {
  it("never appears only in the rerun without a same-side button's legs", () => {
    // Button B's 5V and GND on one side join the 5V and GND nets, so button
    // A's two sides are one net: A raises nothing until B is fixed.
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const a = b.add("push-button-6mm");
    const bad = b.add("push-button-6mm");
    b.wire([uno, "5v"], [a, "p1"]);
    b.wire([uno, "gnd1"], [a, "p3"]);
    const b1 = b.wire([uno, "5v"], [bad, "p1"]);
    const b2 = b.wire([uno, "gnd2"], [bad, "p2"]);
    expect(rules(b.design)).toEqual(["switch-same-side"]);
    // Once B's wires come off, A's short is reported.
    const fixed = deleteWire(deleteWire(b.design, b1), b2);
    const found = runChecks(fixed);
    expect(found.map((w) => w.rule)).toEqual(["switch-short"]);
    expect(found[0].parts[0]).toBe(a);
  });
});

describe("shortsSupply", () => {
  it("is true exactly when rule 12 fires for the part", () => {
    const short = unoButton(["5v", "p1"], ["gnd1", "p3"]);
    expect(shortsSupply(contextOf(short.b.design), short.btn)).toBe(true);
    const ok = unoButton(["d2", "p1"], ["gnd1", "p3"]);
    expect(shortsSupply(contextOf(ok.b.design), ok.btn)).toBe(false);
    const deferred = unoButton(["d2", "p1"], ["5v", "p2"], ["gnd1", "p3"]);
    expect(shortsSupply(contextOf(deferred.b.design), deferred.btn)).toBe(false);
  });
});

describe("switch-short copy", () => {
  it("every field stays within 160 characters with catalog names", () => {
    // Every power pin of every catalog part across a relay's NC (the longest
    // wording) to ground and to each other power pin, and across a button.
    let checked = 0;
    for (const part of CATALOG) {
      if (part.pins instanceof Function) continue;
      const supplies = part.pins.filter(
        (p) => !p.port && ["power-rail", "power-out"].includes(p.kind),
      );
      const ground = part.pins.find((p) => !p.port && p.kind === "ground");
      const ends = [...supplies.map((p) => p.id), ...(ground ? [ground.id] : [])];
      for (const [i, one] of supplies.entries())
        for (const two of ends.slice(i + 1))
          for (const sw of ["relay-module-5v-1ch", "push-button-6mm"])
            for (const lang of ["en", "zh"] as const) {
              const b = builder();
              const id = b.add(part.id);
              const s = b.add(sw);
              const [x, y] = sw === "push-button-6mm" ? ["p1", "p3"] : ["com", "nc"];
              b.wire([s, x], [id, one.id]);
              b.wire([s, y], [id, two]);
              for (const w of runChecks(b.design, lang).filter((v) => v.rule === "switch-short")) {
                checked++;
                for (const t of [w.what, w.why, w.fix])
                  expect(t.length, `${part.id} ${lang}: ${t}`).toBeLessThanOrEqual(160);
              }
            }
    }
    expect(checked).toBeGreaterThan(10);
  });
});

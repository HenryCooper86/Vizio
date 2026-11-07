import { describe, expect, it } from "vitest";
import { runChecks } from "../checks";
import type { Warning } from "../checks/types";
import { addPart, addWire, deleteWire, setSetting } from "../design/commands";
import { newDesign } from "../design/schema";
import type { Design } from "../design/types";
import { getPart } from "../parts/catalog";
import { resolvePins } from "../parts/types";
import { FIRST_WIRING, TUTORIALS, type TutorialDef } from "./defs";
import { stepCopy, stepState, tourCopy, tourState } from "./steps";

const at = { x: 0, y: 0 };

function wire(d: Design, a: [string, string], b: [string, string]): Design {
  const r = addWire(d, { part: a[0], pin: a[1] }, { part: b[0], pin: b[1] });
  expect(r.wireId).not.toBeNull();
  return r.design;
}

describe("tutorial definitions", () => {
  for (const def of TUTORIALS) {
    describe(def.id, () => {
      it("has unique step ids", () => {
        const ids = def.steps.map((s) => s.id);
        expect(new Set(ids).size).toBe(ids.length);
      });

      it("names only its own part keys, catalog parts and real pins", () => {
        for (const type of Object.values(def.parts)) expect(getPart(type), type).toBeDefined();
        const pinsOf = (key: string) => resolvePins(getPart(def.parts[key]!)!, {}).map((p) => p.id);
        const keyOk = (key: string, where: string) => expect(def.parts, where).toHaveProperty([key]);
        for (const s of def.steps) {
          if (s.kind === "add") for (const k of s.keys) keyOk(k, s.id);
          if (s.kind === "setting") {
            keyOk(s.key, s.id);
            const setting = getPart(def.parts[s.key]!)!.settings?.find((x) => x.id === s.setting);
            expect(setting, `${s.id}: ${s.setting}`).toBeDefined();
          }
          if (s.kind === "wire") {
            if (s.quote) keyOk(s.quote.key, s.id);
            for (const p of s.pairs) {
              keyOk(p.pin.key, s.id);
              keyOk(p.to.key, s.id);
              expect(pinsOf(p.pin.key), `${s.id}: ${p.pin.key}.${p.pin.pin}`).toContain(p.pin.pin);
              if (p.to.pin !== "ground")
                expect(pinsOf(p.to.key), `${s.id}: ${p.to.key}.${p.to.pin}`).toContain(p.to.pin);
            }
          }
        }
      });

      it("places every key before a step uses it", () => {
        const placed = new Set<string>();
        for (const s of def.steps) {
          if (s.kind === "add") s.keys.forEach((k) => placed.add(k));
          const used =
            s.kind === "wire"
              ? s.pairs.flatMap((p) => [p.pin.key, p.to.key])
              : s.kind === "setting"
                ? [s.key]
                : [];
          for (const k of used) expect(placed.has(k), `${s.id}: ${k}`).toBe(true);
        }
      });
    });
  }

  it("lists the first tutorial first", () => {
    expect(TUTORIALS[0]).toBe(FIRST_WIRING);
  });
});

/** The first tutorial's design at each point of a walk, wrong turns included. */
function firstWalk(): { d: Design; warnings: Warning[]; next?: boolean }[] {
  const out: { d: Design; warnings: Warning[]; next?: boolean }[] = [];
  const push = (d: Design, next = false) => {
    out.push({ d, warnings: runChecks(d), next });
    out.push({ d, warnings: [], next });
  };
  let d = newDesign("Walk");
  push(d);
  const u = addPart(d, "arduino-uno-r3", at);
  const uno = u.partId!;
  push(u.design);
  const s = addPart(u.design, "hc-sr04", at);
  const sen = s.partId!;
  d = s.design;
  push(d);
  push(wire(d, [uno, "5v"], [uno, "d2"])); // board to board: no strict end
  push(wire(d, [sen, "trig"], [uno, "d9"])); // out of order
  d = wire(d, [uno, "5v"], [sen, "vcc"]); // reversed
  push(d);
  const wrong = addWire(d, { part: sen, pin: "trig" }, { part: uno, pin: "d8" });
  push(wrong.design);
  push(wire(wrong.design, [sen, "echo"], [uno, "d10"]));
  push(deleteWire(wrong.design, wrong.wireId!));
  push(wire(d, [sen, "trig"], [sen, "echo"])); // two strict ends
  d = wire(d, [sen, "trig"], [uno, "d9"]);
  push(d);
  d = wire(d, [sen, "echo"], [uno, "d10"]);
  push(d);
  push(wire(d, [sen, "gnd"], [uno, "d2"]));
  const two = addPart(d, "arduino-uno-r3", at);
  push(wire(two.design, [sen, "gnd"], [two.partId!, "gnd2"]));
  d = wire(d, [sen, "gnd"], [uno, "gnd3"]);
  push(d);
  push(d, true);
  push(newDesign("Fresh"), true);
  return out;
}

describe("the engine runs the first tutorial", () => {
  it("has six steps", () => {
    const st = stepState(FIRST_WIRING, newDesign("x"), [], false);
    expect(st.total).toBe(6);
    expect(st.number).toBe(1);
    expect(st.kind).toBe("add");
    expect(FIRST_WIRING.steps.map((s) => s.id)).toEqual([
      "board",
      "sensor",
      "power",
      "signals",
      "ground",
      "pins",
    ]);
  });

  it("gives the same states and copy as tourState and tourCopy at every point", () => {
    for (const p of firstWalk()) {
      const next = p.next ?? false;
      const mine = stepState(FIRST_WIRING, p.d, p.warnings, next);
      const old = tourState(p.d, p.warnings, next);
      expect(mine).toMatchObject(old);
      for (const lang of ["en", "zh"] as const)
        for (const opts of [{}, { touch: true }, { libraryShown: true }])
          expect(stepCopy(FIRST_WIRING, mine, p.d, p.warnings, { ...opts, lang })).toEqual(
            tourCopy(old, p.d, p.warnings, { ...opts, lang }),
          );
    }
  });

  it("says what kind each step is", () => {
    const kinds = firstWalk().map((p) => {
      const st = stepState(FIRST_WIRING, p.d, p.warnings, p.next ?? false);
      return `${st.step}:${st.kind}`;
    });
    expect(new Set(kinds)).toEqual(
      new Set([
        "board:add",
        "sensor:add",
        "power:wire",
        "signals:wire",
        "ground:wire",
        "pins:panel",
        "done:done",
      ]),
    );
  });
});

// A test-only tutorial for the step kinds the first one doesn't use.
const PRACTICE: TutorialDef = {
  id: "battery-board",
  parts: { board: "arduino-uno-r3", sensor: "hc-sr04" },
  steps: [
    { id: "parts", kind: "add", keys: ["board", "sensor"] },
    {
      id: "gnd",
      kind: "wire",
      pairs: [{ pin: { key: "sensor", pin: "gnd" }, to: { key: "board", pin: "ground" } }],
    },
    {
      id: "back",
      kind: "wire",
      pairs: [{ pin: { key: "board", pin: "d9" }, to: { key: "sensor", pin: "gnd" } }],
    },
    { id: "usb", kind: "setting", key: "board", setting: "usb", value: false, hold: true },
    { id: "kept", kind: "setting", key: "board", setting: "usb", value: false },
    { id: "power", kind: "panel", panel: "power" },
  ],
};

describe("the engine's other step kinds", () => {
  function placed() {
    const u = addPart(newDesign("x"), "arduino-uno-r3", at);
    const s = addPart(u.design, "hc-sr04", at);
    return { d: s.design, uno: u.partId!, sen: s.partId! };
  }

  it("an add step waits for every key and points at the first missing tile", () => {
    const u = addPart(newDesign("x"), "arduino-uno-r3", at);
    const st = stepState(PRACTICE, u.design, [], false);
    expect(st.step).toBe("parts");
    expect(st.targets).toEqual([{ kind: "parts-button" }, { kind: "tile", type: "hc-sr04" }]);
  });

  it("a wire that joins another step's pair is not wrong, even from a strict end", () => {
    const { d, uno, sen } = placed();
    const x = wire(d, [sen, "gnd"], [uno, "d9"]);
    const st = stepState(PRACTICE, x, [], false);
    expect(st.step).toBe("gnd");
    expect(st.wrongWire).toBeNull();
    expect(st.total).toBe(6);
    const y = wire(x, [sen, "gnd"], [uno, "gnd1"]);
    expect(stepState(PRACTICE, y, [], false).step).toBe("usb");
  });

  it("a setting step points at the part and is met by the setting, held by warnings", () => {
    let { d, uno, sen } = placed();
    d = wire(d, [sen, "gnd"], [uno, "gnd1"]);
    d = wire(d, [uno, "d9"], [sen, "gnd"]);
    const st = stepState(PRACTICE, d, [], false);
    expect(st).toMatchObject({ step: "usb", kind: "setting", number: 4, targets: [{ kind: "part", part: uno }] });
    const off = setSetting(d, uno, "usb", false);
    const warn = runChecks(placed().d);
    expect(warn.length).toBeGreaterThan(0);
    expect(stepState(PRACTICE, off, warn, false).step).toBe("usb");
    const panel = stepState(PRACTICE, off, [], false);
    expect(panel).toMatchObject({ step: "power", kind: "panel", number: 6, targets: [{ kind: "power-tab" }] });
    expect(stepState(PRACTICE, off, [], true)).toMatchObject({ step: "done", kind: "done", number: null, targets: [] });
  });

  it("an unset setting counts at its default", () => {
    const def: TutorialDef = {
      ...PRACTICE,
      steps: [
        { id: "parts", kind: "add", keys: ["board"] },
        { id: "usb", kind: "setting", key: "board", setting: "usb", value: true },
        { id: "power", kind: "panel", panel: "power" },
      ],
    };
    const { d } = placed();
    expect(stepState(def, d, [], false).step).toBe("power");
  });
});

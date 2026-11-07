import { describe, expect, it } from "vitest";
import { runChecks } from "../checks";
import { addPart, addWire } from "../design/commands";
import { newDesign } from "../design/schema";
import { strayEnglish } from "../i18n/testing";
import { getPart } from "../parts/catalog";
import { DRIVE_MOTOR, TUTORIALS, type TutorialDef } from "./defs";
import { stepCopy, stepState } from "./steps";

const at = { x: 0, y: 0 };

/** A design that walks a def's steps: parts added by key, wires by key and pin. */
class Walk {
  d = newDesign("Test");
  ids: Record<string, string> = {};
  constructor(readonly def: TutorialDef) {}
  add(...keys: string[]) {
    for (const k of keys) {
      const r = addPart(this.d, this.def.parts[k]!, at);
      this.d = r.design;
      this.ids[k] = r.partId!;
    }
  }
  wire(a: [string, string], b: [string, string]) {
    const r = addWire(
      this.d,
      { part: this.ids[a[0]]!, pin: a[1] },
      { part: this.ids[b[0]]!, pin: b[1] },
    );
    expect(r.wireId).not.toBeNull();
    this.d = r.design;
  }
  rules() {
    return runChecks(this.d).map((w) => w.rule);
  }
  state(next = false) {
    return stepState(this.def, this.d, runChecks(this.d), next);
  }
}

describe("every tutorial has copy", () => {
  for (const def of TUTORIALS) {
    it(`${def.id}: stepCopy works for each step, both languages, every variant`, () => {
      const d = newDesign("Test");
      for (const lang of ["en", "zh"] as const)
        for (const touch of [false, true])
          for (const libraryShown of [false, true]) {
            const states = def.steps.map((s, i) => ({
              step: s.id,
              kind: s.kind,
              number: i + 1,
              total: def.steps.length,
              targets: [],
              wrongWire: null,
            }));
            states.push({ step: "done", kind: "done", number: null, total: def.steps.length, targets: [], wrongWire: null } as never);
            for (const s of states) {
              const c = stepCopy(def, s as never, d, [], { lang, touch, libraryShown });
              expect(c.title).not.toBe("");
              if (lang === "zh") expect(strayEnglish(c.title + c.body, partNames(def))).toEqual([]);
            }
          }
    });
  }
});

function partNames(def: TutorialDef): string[] {
  return Object.values(def.parts).map((t) => getPart(t)!.name);
}

describe("Drive a motor", () => {
  function setup() {
    const w = new Walk(DRIVE_MOTOR);
    return w;
  }
  const power = (w: Walk) => {
    w.wire(["battery", "plus"], ["driver", "vs"]);
    w.wire(["battery", "minus"], ["driver", "gnd"]);
  };
  const motor = (w: Walk) => {
    w.wire(["motor", "m1"], ["driver", "out1"]);
    w.wire(["motor", "m2"], ["driver", "out2"]);
  };

  it("the warnings follow the brief's sequence, step by step", () => {
    const w = setup();
    const seq: string[][] = [];
    const rec = () => seq.push(w.rules());
    w.add("board", "battery");
    rec();
    w.add("driver");
    rec();
    w.add("motor");
    rec();
    power(w);
    rec();
    w.wire(["motor", "m1"], ["driver", "out1"]);
    w.wire(["motor", "m2"], ["driver", "out2"]);
    rec();
    w.wire(["driver", "in1"], ["board", "d7"]);
    w.wire(["driver", "in2"], ["board", "d8"]);
    w.wire(["driver", "in3"], ["board", "d4"]);
    rec();
    w.wire(["driver", "in4"], ["board", "d5"]);
    rec();
    w.wire(["driver", "gnd"], ["board", "gnd1"]);
    rec();
    expect(seq).toEqual([
      [],
      ["unfinished"],
      ["unfinished", "unfinished"],
      ["unfinished", "unfinished"],
      ["unfinished"],
      ["missing-ground", "unfinished"],
      ["missing-ground"],
      [],
    ]);
  });

  it("stepState and copy at each point", () => {
    const w = setup();
    expect(w.state().step).toBe("parts");
    w.add("board", "battery");
    expect(w.state().step).toBe("driver");
    w.add("driver", "motor");
    expect(w.state().step).toBe("power");
    power(w);
    expect(w.state().step).toBe("motor");
    motor(w);
    expect(w.state().step).toBe("inputs");
    for (const [i, p] of [["in1", "d7"], ["in2", "d8"], ["in3", "d4"], ["in4", "d5"]] as const) w.wire(["driver", i], ["board", p]);
    const warnings = runChecks(w.d);
    const s = w.state();
    expect(s.step).toBe("ground");
    expect(s.number).toBe(6);
    const copy = stepCopy(DRIVE_MOTOR, s, w.d, warnings);
    const missing = warnings.find((x) => x.rule === "missing-ground")!;
    expect(copy.body).toContain(missing.what);
    expect(copy.body).toContain("Vizio noticed something");
    w.wire(["driver", "gnd"], ["board", "gnd1"]);
    expect(runChecks(w.d)).toEqual([]);
    expect(w.state().step).toBe("pins");
    expect(w.state(true).step).toBe("done");
    expect(stepCopy(DRIVE_MOTOR, w.state(true), w.d, []).title).toBe("That's it");
  });

  it("grounds wired before the inputs: the ground step is skipped and the finish is clean", () => {
    const w = setup();
    w.add("board", "battery", "driver", "motor");
    power(w);
    motor(w);
    w.wire(["driver", "gnd"], ["board", "gnd1"]);
    expect(w.state().step).toBe("inputs");
    for (const [i, p] of [["in1", "d7"], ["in2", "d8"], ["in3", "d4"]] as const) w.wire(["driver", i], ["board", p]);
    expect(w.state().step).toBe("inputs");
    w.wire(["driver", "in4"], ["board", "d5"]);
    expect(w.state().step).toBe("pins");
    expect(runChecks(w.d)).toEqual([]);
  });

  it("the ground step with no warning to quote says the grounds must be joined", () => {
    const w = setup();
    w.add("board", "battery", "driver", "motor");
    power(w);
    motor(w);
    for (const [i, p] of [["in1", "d7"], ["in2", "d8"], ["in3", "d4"], ["in4", "d5"]] as const) w.wire(["driver", i], ["board", p]);
    const copy = stepCopy(DRIVE_MOTOR, w.state(), w.d, []); // no warnings given
    expect(copy.body).toContain("must be joined");
  });

  it("copy: points, touch and library variants, Chinese without stray English", () => {
    const w = setup();
    const board = getPart("arduino-uno-r3")!.name;
    const driver = getPart("l298n")!.name;
    const at = (n: number, o: Parameters<typeof stepCopy>[4] = {}) => {
      const s = { ...w.state(), step: DRIVE_MOTOR.steps[n]!.id, kind: DRIVE_MOTOR.steps[n]!.kind };
      return stepCopy(DRIVE_MOTOR, s, w.d, [], o);
    };
    expect(at(0, { libraryShown: true }).body).toContain("from the parts library");
    expect(at(0).body).toContain("Open Parts");
    expect(at(0).body).toContain(board);
    expect(at(1).body).toContain(driver);
    expect(at(2).body).toContain("not the board");
    expect(at(3).body).toContain("never on a board pin");
    expect(at(4).body).toContain("can't switch on by itself");
    expect(at(2, { touch: true }).body).toMatch(/\bTap\b/);
    expect(at(2, { touch: true }).body).not.toMatch(/drag/i);
    for (let n = 0; n < DRIVE_MOTOR.steps.length; n++)
      for (const o of [{}, { touch: true }, { libraryShown: true }]) {
        const z = at(n, { ...o, lang: "zh" });
        expect(strayEnglish(z.title + z.body, partNames(DRIVE_MOTOR))).toEqual([]);
      }
    expect(at(2, { touch: true, lang: "zh" }).body).toContain("点按");
  });
});


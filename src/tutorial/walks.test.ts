import { describe, expect, it } from "vitest";
import { runChecks } from "../checks";
import { addPart, addWire, setSetting } from "../design/commands";
import { newDesign } from "../design/schema";
import { article } from "../i18n/checks/shared";
import { partText } from "../i18n/partText";
import { UI } from "../i18n/ui";
import { strayEnglish } from "../i18n/testing";
import { getPart } from "../parts/catalog";
import { BATTERY_BOARD, DRIVE_MOTOR, I2C_SENSOR, SERVO, TUTORIALS, type TutorialDef } from "./defs";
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
  // "Arduino" and "Servo" are names in the servo tutorial's library remark ("Arduino 的 Servo 库").
  return [...Object.values(def.parts).map((t) => getPart(t)!.name), "Arduino", "Servo"];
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


// Real states from stepState, one per step of a def, for the copy checks.
function copyAt(def: TutorialDef, w: Walk, step: string, o: Parameters<typeof stepCopy>[4] = {}, warnings = runChecks(w.d, o?.lang ?? "en")) {
  const i = def.steps.findIndex((x) => x.id === step);
  const real = stepState(def, w.d, warnings, false);
  const s = { ...real, step, kind: def.steps[i]!.kind, number: i + 1 };
  return stepCopy(def, s, w.d, warnings, o);
}
function allCopyClean(def: TutorialDef, w: Walk) {
  for (const s of def.steps)
    for (const o of [{}, { touch: true }, { libraryShown: true }]) {
      const en = copyAt(def, w, s.id, o);
      expect(en.title).not.toBe("");
      const z = copyAt(def, w, s.id, { ...o, lang: "zh" });
      expect(z.title).not.toBe("");
      expect(strayEnglish(z.title + z.body, partNames(def))).toEqual([]);
    }
  const done = stepState(def, w.d, [], true);
  for (const lang of ["en", "zh"] as const) {
    const c = stepCopy(def, done, w.d, [], { lang });
    expect(c.title).not.toBe("");
    if (lang === "zh") expect(strayEnglish(c.title + c.body, partNames(def))).toEqual([]);
  }
}

describe("Power a board from a battery", () => {
  const wires = (w: Walk) => {
    w.wire(["battery", "plus"], ["board", "vin"]);
    w.wire(["battery", "minus"], ["board", "gnd1"]);
  };
  const usbOff = (w: Walk) => {
    w.d = setSetting(w.d, w.ids.board!, "usb", false);
  };

  it("the only warning is the to-do between the battery's two wires", () => {
    const w = new Walk(BATTERY_BOARD);
    const seq: string[][] = [];
    w.add("board", "battery");
    seq.push(w.rules());
    w.wire(["battery", "plus"], ["board", "vin"]);
    seq.push(w.rules());
    w.wire(["battery", "minus"], ["board", "gnd1"]);
    seq.push(w.rules());
    usbOff(w);
    seq.push(w.rules());
    expect(seq).toEqual([[], ["unfinished"], [], []]);
  });

  it("steps: parts, wires, USB off, then the power panel", () => {
    const w = new Walk(BATTERY_BOARD);
    expect(w.state().step).toBe("parts");
    w.add("board", "battery");
    expect(w.state().step).toBe("wires");
    wires(w);
    expect(w.state().step).toBe("usb");
    expect(w.state().targets).toEqual([{ kind: "part", part: w.ids.board }]);
    usbOff(w);
    expect(w.state().step).toBe("power");
    expect(w.state().targets).toEqual([{ kind: "power-tab" }]);
    expect(w.state(true).step).toBe("done");
    expect(runChecks(w.d)).toEqual([]);
  });

  it("USB turned off first: the wire step shows with a 'has no power' note, then goes straight to the panel", () => {
    const w = new Walk(BATTERY_BOARD);
    w.add("board", "battery");
    usbOff(w);
    expect(w.state().step).toBe("wires");
    expect(w.rules()).toContain("unfinished");
    expect(w.rules().every((r) => r === "unfinished")).toBe(true);
    w.wire(["battery", "plus"], ["board", "vin"]);
    w.wire(["battery", "minus"], ["board", "gnd1"]);
    expect(w.state().step).toBe("power");
    expect(runChecks(w.d)).toEqual([]);
  });

  it("copy: VIN and the regulator, the 5V caution, true figures, Chinese clean", () => {
    const w = new Walk(BATTERY_BOARD);
    w.add("board", "battery");
    const wire = copyAt(BATTERY_BOARD, w, "wires");
    expect(wire.body).toContain("VIN");
    expect(wire.body).toContain("regulator");
    expect(wire.body).toContain("7");
    expect(wire.body).toContain("12");
    expect(copyAt(BATTERY_BOARD, w, "wires", { touch: true }).body).toMatch(/\bTap\b/);
    for (const lang of ["en", "zh"] as const)
      expect(copyAt(BATTERY_BOARD, w, "usb", { lang }).body).toContain(partText(lang, "arduino-uno-r3").setting("usb").label);
    expect(copyAt(BATTERY_BOARD, w, "wires").body).toContain("alkaline");
    expect(copyAt(BATTERY_BOARD, w, "power", { lang: "zh" }).title).toBe(UI.zh.panel.power);
    expect(copyAt(BATTERY_BOARD, w, "power", { lang: "zh" }).body).toContain(UI.zh.tutorial.next);
    expect(copyAt(BATTERY_BOARD, w, "parts", { libraryShown: true }).body).toContain("from the parts library");
    expect(copyAt(BATTERY_BOARD, w, "power").body).toContain("Power");
    expect(copyAt(BATTERY_BOARD, w, "wires", { lang: "zh" }).body).toContain("VIN");
    allCopyClean(BATTERY_BOARD, w);
  });
});

describe("Move a servo", () => {
  const power = (w: Walk) => {
    w.wire(["servo", "vplus"], ["battery", "plus"]);
    w.wire(["battery", "minus"], ["servo", "gnd"]);
  };

  it("the warnings follow the actual sequence, step by step", () => {
    const w = new Walk(SERVO);
    const seq: string[][] = [];
    const rec = () => seq.push(w.rules());
    w.add("board");
    rec();
    w.add("servo");
    rec();
    w.add("battery");
    rec();
    w.wire(["servo", "signal"], ["board", "d9"]);
    rec();
    w.wire(["servo", "vplus"], ["battery", "plus"]);
    rec();
    w.wire(["battery", "minus"], ["servo", "gnd"]);
    rec();
    w.wire(["servo", "gnd"], ["board", "gnd1"]);
    rec();
    expect(seq).toEqual([
      [],
      ["unfinished"],
      ["unfinished"],
      ["unfinished"],
      ["unfinished", "unfinished"], // the servo's GND and the battery's −
      ["missing-ground"],
      [],
    ]);
  });

  it("the ground step quotes the live missing-ground warning, in English and Chinese", () => {
    const w = new Walk(SERVO);
    w.add("board", "servo", "battery");
    w.wire(["servo", "signal"], ["board", "d9"]);
    power(w);
    expect(w.state().step).toBe("ground");
    for (const lang of ["en", "zh"] as const) {
      const warnings = runChecks(w.d, lang);
      const m = warnings.find((x) => x.rule === "missing-ground")!;
      const c = stepCopy(SERVO, w.state(), w.d, warnings, { lang });
      expect(c.body).toContain(m.what);
      if (lang === "zh") expect(strayEnglish(c.title + c.body, partNames(SERVO))).toEqual([]);
    }
  });

  it("steps and targets", () => {
    const w = new Walk(SERVO);
    expect(w.state().step).toBe("board");
    w.add("board");
    expect(w.state().step).toBe("parts");
    w.add("servo", "battery");
    expect(w.state().step).toBe("signal");
    w.wire(["servo", "signal"], ["board", "d9"]);
    expect(w.state().step).toBe("power");
    power(w);
    expect(w.state().step).toBe("ground");
    w.wire(["servo", "gnd"], ["board", "gnd1"]);
    expect(runChecks(w.d)).toEqual([]);
    expect(w.state().step).toBe("pins");
    expect(w.state(true).step).toBe("done");
  });

  it("Signal to D8 holds the signal step and names both pins; removing it clears the hint", () => {
    const w = new Walk(SERVO);
    w.add("board", "servo", "battery");
    w.wire(["servo", "signal"], ["board", "d8"]);
    const s = w.state();
    expect(s.step).toBe("signal");
    expect(s.wrongWire).toMatchObject({ from: "Signal", to: "D8" });
    expect(stepCopy(SERVO, s, w.d, runChecks(w.d)).hint).toContain("D8");
    w.d = { ...w.d, wires: [] };
    expect(w.state().wrongWire).toBeNull();
    expect(w.state().step).toBe("signal");
  });

  it("copy: stall current, own pack, D9 is PWM, Chinese clean", () => {
    const w = new Walk(SERVO);
    w.add("board", "servo", "battery");
    expect(copyAt(SERVO, w, "parts").body).not.toContain("825");
    expect(copyAt(SERVO, w, "parts").body).toContain("several hundred mA");
    expect(copyAt(SERVO, w, "parts").body).toContain("its own pack");
    expect(copyAt(SERVO, w, "parts", { lang: "zh" }).body).not.toContain("825");
    expect(copyAt(SERVO, w, "signal").body).toContain("PWM");
    expect(copyAt(SERVO, w, "signal").body).toContain("Servo library");
    expect(copyAt(SERVO, w, "signal", { touch: true }).body).toContain("Servo library");
    expect(copyAt(SERVO, w, "signal", { lang: "zh", touch: true }).body).toContain("Servo 库");
    expect(copyAt(SERVO, w, "signal", { touch: true }).body).toMatch(/\bTap\b/);
    expect(copyAt(SERVO, w, "board", { libraryShown: true }).body).toContain("from the parts library");
    expect(copyAt(SERVO, w, "signal", { lang: "zh" }).body).toContain("PWM");
    expect(copyAt(SERVO, w, "signal", { lang: "zh" }).body).toContain("Servo 库");
    allCopyClean(SERVO, w);
  });
});

describe("Read an I²C sensor", () => {
  const wires = (w: Walk) => {
    w.wire(["sensor", "vcc"], ["board", "5v"]);
    w.wire(["sensor", "sda"], ["board", "a4"]);
    w.wire(["sensor", "scl"], ["board", "a5"]);
  };

  it("the warnings: unfinished through the sensor wires, clean after GND", () => {
    const w = new Walk(I2C_SENSOR);
    const seq: string[][] = [];
    const rec = () => seq.push(w.rules());
    w.add("board");
    rec();
    w.add("sensor");
    rec();
    w.wire(["sensor", "vcc"], ["board", "5v"]);
    rec();
    w.wire(["sensor", "sda"], ["board", "a4"]);
    w.wire(["sensor", "scl"], ["board", "a5"]);
    rec();
    w.wire(["sensor", "gnd"], ["board", "gnd1"]);
    rec();
    expect(seq).toEqual([[], ["unfinished"], ["unfinished"], ["unfinished"], []]);
  });

  it("steps; the ground step holds until the warning is gone", () => {
    const w = new Walk(I2C_SENSOR);
    w.add("board");
    expect(w.state().step).toBe("sensor");
    w.add("sensor");
    expect(w.state().step).toBe("power");
    w.wire(["sensor", "vcc"], ["board", "5v"]);
    expect(w.state().step).toBe("bus");
    w.wire(["sensor", "sda"], ["board", "a4"]);
    w.wire(["sensor", "scl"], ["board", "a5"]);
    expect(w.state().step).toBe("ground");
    w.wire(["sensor", "gnd"], ["board", "gnd1"]);
    expect(w.state().step).toBe("pins");
    expect(w.state(true).step).toBe("done");
  });

  it("copy: SDA/SCL on A4/A5, Chinese clean", () => {
    const w = new Walk(I2C_SENSOR);
    w.add("board", "sensor");
    const bus = copyAt(I2C_SENSOR, w, "bus");
    expect(bus.body).toContain("A4");
    expect(bus.body).toContain("A5");
    expect(bus.body).toContain("SDA");
    expect(copyAt(I2C_SENSOR, w, "bus", { touch: true }).body).toMatch(/\bTap\b/);
    expect(copyAt(I2C_SENSOR, w, "sensor", { libraryShown: true }).body).toContain("from the parts library");
    allCopyClean(I2C_SENSOR, w);
  });

  it("the ground step quotes the live unfinished warning, in English and Chinese", () => {
    const w = new Walk(I2C_SENSOR);
    w.add("board", "sensor");
    wires(w);
    for (const lang of ["en", "zh"] as const) {
      const warnings = runChecks(w.d, lang);
      const u = warnings.find((x) => x.rule === "unfinished")!;
      const c = stepCopy(I2C_SENSOR, w.state(), w.d, warnings, { lang });
      expect(w.state().step).toBe("ground");
      expect(c.body).toContain(u.what);
      if (lang === "zh") expect(strayEnglish(c.title + c.body, partNames(I2C_SENSOR))).toEqual([]);
    }
  });
});

describe("Drive a motor: the ground step quotes the live warning in Chinese", () => {
  it("quotes missing-ground", () => {
    const w = new Walk(DRIVE_MOTOR);
    w.add("board", "battery", "driver", "motor");
    w.wire(["battery", "plus"], ["driver", "vs"]);
    w.wire(["battery", "minus"], ["driver", "gnd"]);
    w.wire(["motor", "m1"], ["driver", "out1"]);
    w.wire(["motor", "m2"], ["driver", "out2"]);
    for (const [i, p] of [["in1", "d7"], ["in2", "d8"], ["in3", "d4"], ["in4", "d5"]] as const) w.wire(["driver", i], ["board", p]);
    const warnings = runChecks(w.d, "zh");
    const m = warnings.find((x) => x.rule === "missing-ground")!;
    const c = stepCopy(DRIVE_MOTOR, w.state(), w.d, warnings, { lang: "zh" });
    expect(c.body).toContain(m.what);
    expect(strayEnglish(c.title + c.body, partNames(DRIVE_MOTOR))).toEqual([]);
  });
});

describe("ground pairs count by ground connectivity", () => {
  const motorToGround = () => {
    const w = new Walk(DRIVE_MOTOR);
    w.add("board", "battery", "driver", "motor");
    w.wire(["battery", "plus"], ["driver", "vs"]);
    w.wire(["battery", "minus"], ["driver", "gnd"]);
    w.wire(["motor", "m1"], ["driver", "out1"]);
    w.wire(["motor", "m2"], ["driver", "out2"]);
    for (const [i, p] of [["in1", "d7"], ["in2", "d8"], ["in3", "d4"], ["in4", "d5"]] as const) w.wire(["driver", i], ["board", p]);
    return w;
  };
  const servoToGround = () => {
    const w = new Walk(SERVO);
    w.add("board", "servo", "battery");
    w.wire(["servo", "signal"], ["board", "d9"]);
    w.wire(["servo", "vplus"], ["battery", "plus"]);
    w.wire(["battery", "minus"], ["servo", "gnd"]);
    return w;
  };

  for (const [name, def, setup] of [
    ["Drive a motor", DRIVE_MOTOR, motorToGround],
    ["Move a servo", SERVO, servoToGround],
  ] as const) {
    it(`${name}: Uno GND to the pack's − joins the grounds: no wrong wire, the step is met, clean finish`, () => {
      const w = setup();
      expect(w.state().step).toBe("ground");
      w.wire(["board", "gnd1"], ["battery", "minus"]);
      expect(runChecks(w.d)).toEqual([]);
      const s = w.state();
      expect(s.wrongWire).toBeNull();
      expect(s.step).toBe("pins");
      expect(stepCopy(def, s, w.d, []).hint).toBeNull();
      expect(w.state(true).step).toBe("done");
    });

    it(`${name}: the pack's − to another Uno GND (tied on the board) also counts`, () => {
      const w = setup();
      w.wire(["battery", "minus"], ["board", "gnd3"]);
      expect(runChecks(w.d)).toEqual([]);
      expect(w.state().wrongWire).toBeNull();
      expect(w.state().step).toBe("pins");
    });
  }

  it("a wire from a strict ground end to a non-ground pin is still wrong", () => {
    const w = setup2();
    w.wire(["battery", "minus"], ["board", "5v"]);
    const s = w.state();
    expect(s.wrongWire).toMatchObject({ from: "−", to: "5V" });
    expect(s.step).toBe("power");
    function setup2() {
      const x = new Walk(DRIVE_MOTOR);
      x.add("board", "battery", "driver", "motor");
      x.wire(["battery", "plus"], ["driver", "vs"]);
      x.wire(["battery", "minus"], ["driver", "gnd"]);
      return x;
    }
  });

  it("the pack's − to the board's ground only: not a wrong wire, but the driver's GND is still open", () => {
    const w = new Walk(DRIVE_MOTOR);
    w.add("board", "battery", "driver", "motor");
    w.wire(["battery", "plus"], ["driver", "vs"]);
    // The pack's − only reaches the board's ground: the driver's GND is still open.
    w.wire(["battery", "minus"], ["board", "gnd1"]);
    const s = w.state();
    expect(s.wrongWire).toBeNull();
    expect(s.step).toBe("power");
    expect(s.targets).toContainEqual({ kind: "pin", ref: { part: w.ids.driver, pin: "gnd" } });
  });

  it("non-ground pairs stay strict: Signal reaching D9 only through another wire is not met", () => {
    const w = new Walk(SERVO);
    w.add("board", "servo", "battery");
    w.wire(["servo", "signal"], ["battery", "plus"]);
    w.wire(["battery", "plus"], ["board", "d9"]);
    const s = w.state();
    expect(s.step).toBe("signal");
    expect(s.wrongWire).toMatchObject({ from: "Signal" });
  });
});

describe("setting steps and copy fixes", () => {
  const ready = () => {
    const w = new Walk(BATTERY_BOARD);
    w.add("board", "battery");
    w.wire(["battery", "plus"], ["board", "vin"]);
    w.wire(["battery", "minus"], ["board", "gnd1"]);
    return w;
  };

  it("the USB step has a touch wording in both languages", () => {
    const w = ready();
    expect(w.state().step).toBe("usb");
    const en = copyAt(BATTERY_BOARD, w, "usb", { touch: true }).body;
    expect(en).toMatch(/^Tap the /);
    expect(en).not.toMatch(/Click/);
    expect(copyAt(BATTERY_BOARD, w, "usb").body).toMatch(/^Click the /);
    const zh = copyAt(BATTERY_BOARD, w, "usb", { touch: true, lang: "zh" }).body;
    expect(zh).toContain("点按");
    expect(zh).not.toContain("点击");
  });

  it("a setting step held by an unrelated warning points at the warnings and quotes it", () => {
    const w = ready();
    w.d = setSetting(w.d, w.ids.board!, "usb", false);
    w.d = addPart(w.d, "hc-sr04", at).design; // an extra, unwired part: "unfinished"
    const warnings = runChecks(w.d);
    expect(warnings.length).toBeGreaterThan(0);
    const s = w.state();
    expect(s.step).toBe("usb");
    expect(s.targets).toEqual([{ kind: "warnings" }]);
    for (const lang of ["en", "zh"] as const) {
      const ws = runChecks(w.d, lang);
      const c = stepCopy(BATTERY_BOARD, s, w.d, ws, { lang });
      expect(c.body).toContain(ws[0]!.what);
      if (lang === "en") {
        expect(c.body).toContain("One more thing");
        expect(c.body).not.toContain("turn off");
      } else expect(c.body).toContain("还有一件事");
    }
    // Not yet turned off: the step still points at the board, with its own words.
    const v = ready();
    v.d = addPart(v.d, "hc-sr04", at).design;
    expect(v.state().targets).toEqual([{ kind: "part", part: v.ids.board }]);
    expect(stepCopy(BATTERY_BOARD, v.state(), v.d, runChecks(v.d)).body).toContain("turn off");
  });

  it("the Power step doesn't call Power a tab (it is a section on wide screens)", () => {
    const w = ready();
    for (const lang of ["en", "zh"] as const) {
      const c = copyAt(BATTERY_BOARD, w, "power", { lang });
      expect(c.title + c.body).not.toMatch(/\btab\b/i);
      expect(c.title + c.body).not.toContain("标签页");
    }
    expect(copyAt(BATTERY_BOARD, w, "power").body).toContain("Power");
  });

  it("Drive a motor's parts step uses the right articles from the names", () => {
    const w = new Walk(DRIVE_MOTOR);
    const board = getPart("arduino-uno-r3")!.name;
    const battery = getPart("aa-pack-6")!.name;
    for (const o of [{}, { libraryShown: true }]) {
      const body = copyAt(DRIVE_MOTOR, w, "parts", o).body;
      expect(body).toContain(article(board));
      expect(body).toContain(article(battery));
    }
  });
});

// @vitest-environment node
// The starter program (no DOM here: it also runs at build time). What each
// part's code does is run for real in pico.run.test.ts and, with Docker, in
// lab/test/starterProgram.test.ts; these tests hold its shape.

import { describe, expect, it, vi } from "vitest";
import { builder } from "../checks/testing";
import { runChecks } from "../checks";
import { addPart, addWire, renameDesign, renamePart } from "../design/commands";
import type { Design } from "../design/types";
import { EXAMPLES } from "../examples";
import { pinSetup } from "../export/pinSetup";
import { boardLanguage } from "../export/pinSetupModel";
import type { Lang } from "../i18n/lang";
import { STARTER } from "../i18n/starterProgram";
import { wiringOf, wiringPairs } from "../wiring/pairs";
import { programPlan } from "./plan";
import { starterProgram } from "./starterProgram";
import type { StarterProgram } from "./starterProgram";
import { BENCHES, bench } from "./testing";

vi.mock("../checks", async (original) => {
  const real = await original<typeof import("../checks")>();
  return { ...real, runChecks: vi.fn(real.runChecks) };
});

const typeOf = (d: Design, id: string) => d.parts.find((p) => p.id === id)!.type;
const types = (d: Design, ids: string[]) => ids.map((id) => typeOf(d, id));
const program = (d: Design, board: string, lang: Lang = "en"): StarterProgram => {
  const p = starterProgram(d, board, lang);
  if (!p) throw new Error("no program");
  return p;
};

/** The code with its comments dropped and its strings emptied, line by line. */
export function bones(p: StarterProgram): string {
  const c = p.language === "arduino" ? "//" : "#";
  return p.code
    .split("\n")
    .map((line) => {
      let out = "";
      for (let i = 0; i < line.length; i++) {
        if (line.startsWith(c, i) && !(c === "#" && p.language === "arduino")) break;
        const q = line[i];
        if (q === '"' || q === "'") {
          let j = i + 1;
          while (j < line.length && line[j] !== q) j += line[j] === "\\" ? 2 : 1;
          if (j >= line.length) throw new Error(`a string left open: ${line}`);
          out += `${q}${q}`;
          i = j;
        } else out += q;
      }
      return out.trimEnd();
    })
    .filter((l) => l !== "")
    .join("\n");
}

type Case = [name: string, design: Design, board: string];
const cases: Case[] = [
  ...wiringPairs().flatMap((pair): Case[] => {
    const w = wiringOf(pair.part, pair.board);
    return w ? [[pair.slug, w.plan.design, w.boardId]] : [];
  }),
  ...EXAMPLES.flatMap((e): Case[] => {
    const d = e.build("en");
    return d.parts.filter((p) => boardLanguage(p.type)).map((p): Case => [`example ${e.id}`, d, p.id]);
  }),
  ...Object.entries(BENCHES).map(([n, make]): Case => {
    const b = make();
    return [`bench ${n}`, b.design, b.board];
  }),
];

describe("starterProgram over every part on every board, every example and every bench", () => {
  it("has enough to look at", () => expect(cases.length).toBeGreaterThan(500));

  it("gives a sound program, the same each time, in both languages", () => {
    let made = 0;
    for (const [name, d, board] of cases) {
      const en = starterProgram(d, board, "en");
      const zh = starterProgram(d, board, "zh");
      expect(Boolean(en), name).toBe(Boolean(zh));
      if (!en || !zh) continue;
      made += 1;
      const setup = pinSetup(d, board, "en")!;
      expect(en.language, name).toBe(setup.language);
      expect(starterProgram(d, board, "en"), name).toEqual(en);
      expect(en.covered.length, name).toBeGreaterThan(0);
      expect(en.covered.filter((id) => en.left.includes(id)), name).toEqual([]);
      expect([zh.covered, zh.left, zh.filename], name).toEqual([en.covered, en.left, en.filename]);
      expect(en.filename, name).toMatch(/^[\w-]+-starter\.(ino|py)$/u);
      for (const p of [en, zh]) {
        expect(p.code, name).not.toMatch(/undefined|NaN|\[object|\{\d\}|\bnull\b|\t|[\u202a-\u202e\u2066-\u2069]/);
        expect(bones(p), name).toMatch(/^[\x20-\x7e\n]*$/);
      }
      // The same program: only its comments and its words differ.
      expect(bones(zh), name).toBe(bones(en));
      // Wrong pin data is the worst bug: every pin's name and number is the pin setup code's own.
      const numbers = (code: string) => new Set(code.match(/^(?:const int )?[A-Z][A-Z0-9_]* = A?\d+(?=;? +(?:\/\/|#))/gm) ?? []);
      const known = numbers(setup.code);
      for (const line of numbers(en.code)) if (!/^(I2C|SPI)_BUS /.test(line)) expect(known.has(line), `${name}: ${line}`).toBe(true);
      // Each part left out is named with its reason.
      const header = en.code.split("\n\n")[0];
      expect(header.split("\n").filter((l) => /^(\/\/|#) - /.test(l)).length, name).toBeGreaterThanOrEqual(en.left.length);
      if (en.left.length) expect(header, name).toContain(STARTER.en.notIncluded);
      expect(header, name).toContain(STARTER.en.checkPins);
    }
    expect(made).toBeGreaterThan(380);
  }, 60_000);

  it("leaves out nothing it could use: every part on the benches has code, in every language, but for the stated ones", () => {
    const left = Object.entries(BENCHES).map(([n, make]) => {
      const { design, board } = make();
      return [n, programPlan(design, board, "en")!.left.map((l) => `${typeOf(design, l.id)}: ${l.reason.why}`)];
    });
    expect(Object.fromEntries(left.filter(([, l]) => l.length))).toEqual({
      pi: ["photoresistor-ky018: noAnalog"],
      rdkX3: ["dht22: dhtTiming", "sg90: servoPwm", "vl53l0x: tofLibrary", "bus-servo-adapter: noBusServo"],
    });
  });

  it("runs the checks once: a build makes over a thousand of these", () => {
    const { design, board } = BENCHES.unoSensors();
    vi.mocked(runChecks).mockClear();
    starterProgram(design, board, "en");
    expect(runChecks).toHaveBeenCalledTimes(1);
  });
});

describe("when there is no program", () => {
  it("is null with nothing wired, for a part that isn't a board, and for an unknown id", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const led = b.add("led-5mm");
    expect(starterProgram(b.design, uno, "en")).toBeNull();
    expect(starterProgram(b.design, led, "en")).toBeNull();
    expect(starterProgram(b.design, "nope", "en")).toBeNull();
  });

  it("is null when the only wired part can't be used, as an analog sensor on a Pi", () => {
    const { design, board } = bench("raspberry-pi-5", [["photoresistor-ky018", { s: "pin7" }]]);
    expect(pinSetup(design, board, "en")).not.toBeNull();
    expect(starterProgram(design, board, "en")).toBeNull();
  });
});

describe("safe by default", () => {
  it("turns a motor's pins off before anything else, warns, and waits 3 seconds before anything moves", () => {
    for (const n of ["unoMotors", "mega", "esp32Moves", "picoMoves", "pi", "rdk"]) {
      const { design, board } = BENCHES[n]();
      const { code } = program(design, board);
      const at = (s: string | RegExp) => {
        const i = typeof s === "string" ? code.indexOf(s) : code.search(s);
        expect(i, `${n}: ${s}`).toBeGreaterThan(-1);
        return i;
      };
      const warn = at(STARTER.en.keepClear);
      expect(at(STARTER.en.stopFirst), n).toBeLessThan(warn);
      expect(code.slice(warn), n).toMatch(/^[^\n]*\n +(delay\(3000\);|time\.sleep\(3\))|^[^\n]*\ntime\.sleep\(3\)/);
      expect(code, n).toContain(STARTER.en.movesOnce);
    }
  });

  it("only reads the bus servos, and never waits forever for an echo or a serial line", () => {
    const { design, board } = BENCHES.mega();
    const code = program(design, board).code;
    expect(code).toContain("ReadPos(3)");
    expect(code).not.toMatch(/WritePos|EnableTorque/);
    const uno = BENCHES.unoSensors();
    expect(program(uno.design, uno.board).code).not.toMatch(/pulseIn\([^,]+, HIGH\)/);
    expect(code).toContain("gps.setTimeout(1200);");
  });
});

describe("Uploading with a wire on D0", () => {
  const onD0 = (type: string, wired: boolean) =>
    bench(type, [["led-5mm", { anode: "d8" }], ...(wired ? [["bus-servo-adapter", { tx: "d1", rx: "d0" }] as ["bus-servo-adapter", Record<string, string>]] : [])]);

  it.each(["arduino-uno-r3", "arduino-nano"])("%s: the header says to take the wire off D0 and put it back, in both languages", (type) => {
    const { design, board } = onD0(type, true);
    const en = program(design, board);
    expect(en.code.split("\n\n")[0]).toContain("// Uploading uses D0: take the wire off D0 while you upload this sketch, then put it back.");
    expect(program(design, board, "zh").code.split("\n\n")[0]).toContain("// 上传程序要用到 D0：上传这个程序时请先拔下 D0 上的导线，上传完再接回去。");
    // The part itself is on the pins the sketch prints through, so it is left out, and says so.
    expect(types(design, en.left)).toEqual(["bus-servo-adapter"]);
  });

  it("says nothing of it while D0 is free, and on a board that uploads another way", () => {
    for (const type of ["arduino-uno-r3", "arduino-nano"]) {
      const { design, board } = onD0(type, false);
      for (const lang of ["en", "zh"] as const) expect(program(design, board, lang).code).not.toContain("D0");
    }
    const esp = bench("esp32-devkitc", [["led-5mm", { anode: "gpio4" }], ["push-button-6mm", { p1: "gpio3", p3: "gnd1" }]]);
    expect(program(esp.design, esp.board).code).not.toContain(STARTER.en.uploadD0);
  });
});

// ---- through a level shifter: the board's pin goes to LVn, HVn to the part

type Rails = { v3: string; v5: string; gnd: string };
const RAILS: Record<string, Rails> = {
  "esp32-devkitc": { v3: "3v3", v5: "5v", gnd: "gnd1" },
  "pi-pico-2": { v3: "pin36", v5: "pin40", gnd: "pin38" },
  "raspberry-pi-5": { v3: "pin1", v5: "pin2", gnd: "pin6" },
  "rdk-x5": { v3: "pin1", v5: "pin2", gnd: "pin6" },
  "arduino-uno-r3": { v3: "3v3", v5: "5v", gnd: "gnd1" },
};

/** A 5 V part behind a powered BSS138, as a maker (or "Connect it for me") wires it; no `v` for one that needs a supply of its own. */
function shifted(boardType: string, partType: string, power: { v?: string; gnd: string }, signals: Record<string, string>, straight: Record<string, string> = {}) {
  const b = builder();
  const r = RAILS[boardType];
  const board = b.add(boardType);
  const part = b.add(partType);
  const shifter = b.add("level-shifter-bss138");
  if (power.v) b.wire([part, power.v], [board, r.v5]);
  b.wire([part, power.gnd], [board, r.gnd]);
  b.wire([shifter, "hv"], [board, r.v5]);
  b.wire([shifter, "lv"], [board, r.v3]);
  b.wire([shifter, "gnd1"], [board, r.gnd]);
  Object.entries(signals).forEach(([pin, to], i) => {
    b.wire([board, to], [shifter, `lv${i + 1}`]);
    b.wire([shifter, `hv${i + 1}`], [part, pin]);
  });
  for (const [pin, to] of Object.entries(straight)) b.wire([part, pin], [board, to]);
  return { design: b.design, board, part, shifter };
}

describe("a signal through the level shifter", () => {
  const sonar: [string, string, string, RegExp[]][] = [
    ["esp32-devkitc", "gpio17", "gpio16", [/const int LEVEL_SHIFTER_BSS138_LV1 = 16;/, /pinMode\(LEVEL_SHIFTER_BSS138_LV1, INPUT\)/, /pulseIn\(LEVEL_SHIFTER_BSS138_LV1, HIGH, 30000\)/, /digitalWrite\(HC_SR04_TRIG, HIGH\)/]],
    ["pi-pico-2", "pin21", "pin22", [/^LEVEL_SHIFTER_BSS138_LV1 = 17 /m, /level_shifter_bss138_lv1 = Pin\(LEVEL_SHIFTER_BSS138_LV1, Pin\.IN\)/, /time_pulse_us\(level_shifter_bss138_lv1, 1, 30000\)/]],
    ["raspberry-pi-5", "pin16", "pin18", [/^LEVEL_SHIFTER_BSS138_LV1 = 24 /m, /= DistanceSensor\(echo=LEVEL_SHIFTER_BSS138_LV1, trigger=HC_SR04_TRIG, max_distance=4, queue_len=1, partial=True\)/]],
    ["rdk-x5", "pin16", "pin18", [/^LEVEL_SHIFTER_BSS138_LV1 = 18 /m, /GPIO\.setup\(LEVEL_SHIFTER_BSS138_LV1, GPIO\.IN\)/, /while GPIO\.input\(LEVEL_SHIFTER_BSS138_LV1\) == GPIO\.HIGH and end < give_up/]],
  ];
  it.each(sonar)("%s times an HC-SR04's Echo on the board pin the shifter's LV side is on", (type, trig, echo, wants) => {
    const { design, board, part, shifter } = shifted(type, "hc-sr04", { v: "vcc", gnd: "gnd" }, { echo }, { trig });
    expect(runChecks(design).filter((w) => w.severity === "problem")).toEqual([]);
    const p = program(design, board);
    expect(p.covered.sort()).toEqual([part, shifter].sort());
    expect(p.left).toEqual([]);
    for (const want of wants) expect(p.code).toMatch(want);
    // The pin's comment names the part behind the shifter, not only the shifter.
    expect(p.code).toMatch(/LEVEL_SHIFTER_BSS138_LV1 = \d+;? +(\/\/|#) Logic level shifter \(4-channel\) · LV1 -> HC-SR04 ultrasonic sensor/);
  });

  const strips: [string, string, RegExp][] = [
    ["esp32-devkitc", "gpio23", /Adafruit_NeoPixel strip\(8, LEVEL_SHIFTER_BSS138_LV1, NEO_GRB/],
    ["pi-pico-2", "pin12", /neopixel\.NeoPixel\(Pin\(LEVEL_SHIFTER_BSS138_LV1\), 8\)/],
    ["raspberry-pi-5", "pin19", /send_colours\(colours\)/],
    ["rdk-x5", "pin19", /send_colours\(colours\)/],
  ];
  it.each(strips)("%s drives a WS2812B's data line through it", (type, din, want) => {
    const { design, board, part, shifter } = shifted(type, "ws2812b-strip", { gnd: "gnd" }, { din });
    const p = program(design, board);
    expect(p.covered.sort()).toEqual([part, shifter].sort());
    expect(p.code).toMatch(want);
  });

  it.each([["esp32-devkitc", "gpio21", "gpio22"], ["pi-pico-2", "pin6", "pin7"], ["raspberry-pi-5", "pin3", "pin5"], ["rdk-x5", "pin3", "pin5"]])("%s reaches an LCD's two I2C lines through two channels", (type, sda, scl) => {
    const { design, board, part, shifter } = shifted(type, "lcd-1602-i2c", { gnd: "gnd" }, { sda, scl });
    const p = program(design, board);
    expect(p.covered.sort()).toEqual([part, shifter].sort());
    if (type.startsWith("esp32")) expect(p.code).toContain("Wire.begin(LEVEL_SHIFTER_BSS138_LV1, LEVEL_SHIFTER_BSS138_LV2);");
    if (type.startsWith("pi-pico")) expect(p.code).toContain("i2c = I2C(0, sda=Pin(LEVEL_SHIFTER_BSS138_LV1), scl=Pin(LEVEL_SHIFTER_BSS138_LV2))");
  });

  it("a 5 V Uno sends to a 3.3 V HC-05 the other way, HV to LV", () => {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const bt = b.add("hc05-bluetooth");
    const s = b.add("level-shifter-bss138");
    b.wire([bt, "vcc"], [uno, "5v"]);
    b.wire([bt, "gnd"], [uno, "gnd1"]);
    b.wire([bt, "txd"], [uno, "d10"]);
    b.wire([uno, "d11"], [s, "hv3"]);
    b.wire([s, "lv3"], [bt, "rxd"]);
    b.wire([s, "hv"], [uno, "5v"]);
    b.wire([s, "lv"], [uno, "3v3"]);
    b.wire([s, "gnd1"], [uno, "gnd2"]);
    const p = program(b.design, uno);
    expect(p.covered.sort()).toEqual([bt, s].sort());
    expect(p.code).toContain("SoftwareSerial bluetooth(HC05_BLUETOOTH_TXD, LEVEL_SHIFTER_BSS138_HV3);");
    expect(p.code).toMatch(/LEVEL_SHIFTER_BSS138_HV3 = 11;/);
  });

  it("a shifter no used part goes through is left out with that reason", () => {
    const b = builder();
    const pico = b.add("pi-pico-2");
    const led = b.add("led-5mm");
    const s = b.add("level-shifter-bss138");
    b.wire([led, "anode"], [pico, "pin20"]);
    b.wire([s, "lv1"], [pico, "pin21"]);
    const p = program(b.design, pico);
    expect(p.left).toEqual([s]);
    expect(p.code).toContain(`# - Logic level shifter (4-channel): ${STARTER.en.reasons.shifterIdle}`);
  });
});

// ---- a bare motor: the driver and its own supply come with it

type MotorPins = { in1: string; in2: string; speed: string; standby: string };
function bareTT(boardType: string, pins: MotorPins) {
  const b = builder();
  const r = RAILS[boardType];
  const board = b.add(boardType);
  const motor = b.add("tt-gear-motor");
  const driver = b.add("tb6612fng");
  const pack = b.add("aa-pack-4");
  b.wire([pack, "plus"], [driver, "vm"]);
  b.wire([pack, "minus"], [driver, "gnd1"]);
  b.wire([driver, "gnd2"], [board, r.gnd]);
  b.wire([driver, "vcc"], [board, boardType.startsWith("arduino") ? r.v5 : r.v3]);
  b.wire([driver, "ao1"], [motor, "m1"]);
  b.wire([driver, "ao2"], [motor, "m2"]);
  b.wire([driver, "ain1"], [board, pins.in1]);
  b.wire([driver, "ain2"], [board, pins.in2]);
  for (const [pin, to] of [["pwma", pins.speed], ["stby", pins.standby]]) b.wire([driver, pin], [board, to]);
  return { design: b.design, board, motor, driver, pack };
}

const TT: [string, MotorPins][] = [
  ["arduino-uno-r3", { in1: "d7", in2: "d8", speed: "d5", standby: "d4" }],
  ["esp32-devkitc", { in1: "gpio26", in2: "gpio27", speed: "gpio25", standby: "gpio33" }],
  ["pi-pico-2", { in1: "pin21", in2: "pin22", speed: "pin20", standby: "pin19" }],
  ["raspberry-pi-5", { in1: "pin16", in2: "pin18", speed: "pin12", standby: "pin22" }],
  ["rdk-x5", { in1: "pin16", in2: "pin18", speed: "pin33", standby: "pin22" }],
];

describe("a bare TT motor behind a TB6612FNG with its own supply", () => {
  it.each(TT)("%s wakes the driver, turns the motor forward and back, and stops it", (type, pins) => {
    const { design, board, motor, driver } = bareTT(type, pins);
    expect(runChecks(design).filter((w) => w.severity === "problem")).toEqual([]);
    const p = program(design, board);
    expect(p.covered.sort()).toEqual([motor, driver].sort());
    expect(p.left).toEqual([]); // the batteries aren't wired to the board, and need no code
    expect(p.code).toContain("TT gear motor (TB6612FNG motor driver A01/A02)");
    const turns: Record<string, RegExp> = {
      arduino: /STBY, HIGH\);[\s\S]*AIN1, HIGH\);\n +pulsePin\(TB6612FNG_PWMA, 60, 800\);\n +digitalWrite\(TB6612FNG_AIN1, LOW\);[\s\S]*AIN2, HIGH\);\n +pulsePin\(TB6612FNG_PWMA, 60, 800\);\n +digitalWrite\(TB6612FNG_AIN2, LOW\);[\s\S]*STBY, LOW\);\n}/,
      micropython: /stby\.value\(1\)[\s\S]*ain1\.value\(1\)\n +pulse_pin\(tb6612fng_pwma\.value, 60, 0\.8\)\n +tb6612fng_ain1\.value\(0\)[\s\S]*ain2\.value\(1\)\n +pulse_pin[\s\S]*ain2\.value\(0\)[\s\S]*stby\.value\(0\)/,
      gpiozero: /motor = Motor\(TB6612FNG_AIN1, TB6612FNG_AIN2, enable=TB6612FNG_PWMA\)[\s\S]*stby\.value = 1[\s\S]*motor\.forward\(0\.6\)\n +time\.sleep\(0\.8\)\n +motor\.stop\(\)[\s\S]*motor\.backward\(0\.6\)\n +time\.sleep\(0\.8\)\n +motor\.stop\(\)[\s\S]*stby\.value = 0/,
      hobot: /STBY, 1\)[\s\S]*AIN1, 1\)\n +pulse_pin[\s\S]*AIN1, 0\)[\s\S]*AIN2, 1\)\n +pulse_pin[\s\S]*AIN2, 0\)[\s\S]*STBY, 0\)/,
    };
    expect(p.code).toMatch(turns[p.language]);
    expect(p.code).toMatch(/^ *(try_motor\(\)|tryMotor\(\);)$/m);
  });
});

function bareStepper(boardType: string, step: string, dir: string, en?: string) {
  const b = builder();
  const r = RAILS[boardType];
  const board = b.add(boardType);
  const motor = b.add("nema17-stepper");
  const driver = b.add("a4988");
  const pack = b.add("lipo-3s");
  b.wire([pack, "plus"], [driver, "vmot"]);
  b.wire([pack, "minus"], [driver, "gnd1"]);
  b.wire([driver, "gnd2"], [board, r.gnd]);
  b.wire([driver, "vdd"], [board, boardType.startsWith("arduino") ? r.v5 : r.v3]);
  b.wire([driver, "rst"], [driver, "slp"]);
  b.wire([driver, "out1a"], [motor, "a1"]);
  b.wire([driver, "out1b"], [motor, "a2"]);
  b.wire([driver, "out2a"], [motor, "b1"]);
  b.wire([driver, "out2b"], [motor, "b2"]);
  b.wire([driver, "step"], [board, step]);
  b.wire([driver, "dir"], [board, dir]);
  if (en) b.wire([driver, "en"], [board, en]);
  return { design: b.design, board, motor, driver };
}

describe("a bare NEMA 17 behind an A4988 with its own supply", () => {
  it.each([
    ["arduino-uno-r3", "d3", "d4", "d5"],
    ["esp32-devkitc", "gpio18", "gpio19", "gpio23"],
    ["pi-pico-2", "pin21", "pin22", "pin20"],
    ["raspberry-pi-5", "pin16", "pin18", "pin22"],
    ["rdk-x5", "pin16", "pin18", "pin22"],
  ])("%s steps it 50 steps each way, with and without EN wired", (type, step, dir, en) => {
    for (const enable of [undefined, en]) {
      const { design, board, motor, driver } = bareStepper(type, step, dir, enable);
      expect(runChecks(design).filter((w) => w.severity === "problem")).toEqual([]);
      const p = program(design, board);
      expect(p.covered.sort()).toEqual([motor, driver].sort());
      expect(p.left).toEqual([]);
      expect(p.code).toMatch(/NEMA 17 stepper motor:"?,? ?"?50 steps one way/);
      expect(p.code.match(/take_?[sS]teps\(.*A?4988_(STEP|step).*, 50\)/g)).toHaveLength(2);
      expect(/A4988_EN/.test(p.code)).toBe(Boolean(enable));
      expect(p.code).toMatch(/^ *(try_stepper\(\)|tryStepper\(\);)$/m);
    }
  });
});

describe("names are untrusted text", () => {
  const NASTY = [
    '"); EVIL(); //',
    "*/ EVIL(); /*",
    "\\\" EVIL() \\",
    "'''\"\"\" EVIL()",
    "a\nEVIL()\r\nEVIL();",
    "a\u2028EVIL()\u2029EVIL()\u0085EVIL()",
    "\u202eEVIL()\u202c\u200b",
    "??/\" EVIL() ??/",
    "%s {0} ${EVIL()} EVIL()\\",
    "红外 EVIL() 😀",
  ];
  it("a name can't leave its comment or string in any language", () => {
    for (const make of [BENCHES.unoMotors, BENCHES.mega, BENCHES.pico, BENCHES.pi, BENCHES.rdk, BENCHES.esp32Moves])
      for (const nasty of NASTY) {
        const { design, board } = make();
        let d = renameDesign(design, nasty);
        for (const p of design.parts) d = renamePart(d, p.id, nasty);
        for (const lang of ["en", "zh"] as const) {
          const p = program(d, board, lang);
          expect(bones(p), nasty).not.toMatch(/EVIL\(/);
          expect(bones(p), nasty).toMatch(/^[\x20-\x7e\n]*$/);
          expect(p.code).not.toMatch(/[\u2028\u2029\u0085\u202a-\u202e\r]|(\\|\?\?\/)$/m);
          // Every line that isn't code is a comment: no name put one of its own.
          expect(p.code.split("\n").filter((l) => /^\s*EVIL\s*\(/.test(l))).toEqual([]);
        }
      }
  });
});

describe("the words and the header", () => {
  it("has Chinese for everything but units and axes, with the same readings in each line", () => {
    const CJK = /[一-鿿]/;
    const same = ["joystickX", "joystickY", "luxReading", "fuelReading", "pip"];
    const walk = (en: unknown, zh: unknown, path: string) => {
      if (typeof en === "string") {
        expect(zh, path).toBeTypeOf("string");
        if (!same.includes(path)) expect(zh as string, path).toMatch(CJK);
        expect((zh as string).match(/\{\d\}/g)?.sort() ?? [], path).toEqual(en.match(/\{\d\}/g)?.sort() ?? []);
      } else if (en && typeof en === "object") for (const [k, v] of Object.entries(en)) walk(v, (zh as Record<string, unknown>)[k], k);
    };
    walk(STARTER.en, STARTER.zh, "");
  });

  it("counts the design's problems as pin setup does", () => {
    // A 5 V pin straight into the HC-05's 3.3 V input is a problem.
    const { design, board } = bench("arduino-uno-r3", [["led-5mm", { anode: "d8" }], ["hc05-bluetooth", { txd: "d10", rxd: "d11" }]]);
    const p = program(design, board);
    const count = pinSetup(design, board, "en")!.code.split("\n").find((l) => l.includes("problem"));
    expect(count).toBeTruthy();
    expect(p.code).toContain(count!);
    expect(types(design, p.covered)).toEqual(["led-5mm"]);
    expect(p.code).toContain(STARTER.en.leftPart("HC-05 Bluetooth module", STARTER.en.reasons.problem));
  });
});

describe("two distance sensors on a Raspberry Pi", () => {
  const two = (shareTrig: boolean) => {
    const first = shifted("raspberry-pi-5", "hc-sr04", { v: "vcc", gnd: "gnd" }, { echo: "pin18" }, { trig: "pin16" });
    const second = addPart(first.design, "hc-sr04", { x: 0, y: 0 });
    let d = second.design;
    const wire = (a: [string, string], b: [string, string]) => (d = addWire(d, { part: a[0], pin: a[1] }, { part: b[0], pin: b[1] }).design);
    wire([second.partId!, "vcc"], [first.board, "pin4"]);
    wire([second.partId!, "gnd"], [first.board, "pin9"]);
    wire([second.partId!, "echo"], [first.shifter, "hv2"]);
    wire([first.shifter, "lv2"], [first.board, "pin22"]);
    wire([second.partId!, "trig"], [first.board, shareTrig ? "pin16" : "pin15"]);
    return program(d, first.board);
  };

  it("uses gpiozero's own sensor for each", () => {
    const p = two(false);
    expect(p.left).toEqual([]);
    expect(p.code.match(/= DistanceSensor\(/g)).toHaveLength(2);
    expect(p.code).not.toContain("time.perf_counter()");
  });

  it("leaves the second out, and says why, where they share a Trig pin: gpiozero gives a pin to one device only", () => {
    const p = two(true);
    expect(p.left).toHaveLength(1);
    expect(p.code.match(/= DistanceSensor\(/g)).toHaveLength(1);
    expect(p.code).toContain("# - HC-SR04 ultrasonic sensor 2: it shares a pin with HC-SR04 ultrasonic sensor, which this program uses");
  });
});

it("gives a serial bus servo's answer time to arrive, so one late reply is not read as the next servo's", () => {
  const d = EXAMPLES.find((e) => e.id === "pi5-robot-dog")!.build("en");
  const board = d.parts.find((p) => boardLanguage(p.type))!.id;
  expect(program(d, board).code.match(/serial\.Serial\(\w+, 1000000, timeout=0\.1\)/g)).toHaveLength(2);
});

describe("the SSD1331 and the Sharp Memory LCD (R204)", () => {
  /** A board with the screen on its SPI pins; `cs` picks the Sharp screen's chip select pin. */
  function rig(board: string, type: string, pins: Record<string, string>) {
    const b = builder();
    const bd = b.add(board);
    const s = b.add(type);
    for (const [pin, to] of Object.entries(pins)) b.wire([s, pin], [bd, to]);
    return { d: b.design, bd, s };
  }

  it("the SSD1331 sends its command parameters with DC low and has no write command", () => {
    const { d, bd } = rig("arduino-uno-r3", "ssd1331-oled-96x64", { vcc: "5v", gnd: "gnd1", sck: "d13", mosi: "d11", cs: "d10", dc: "d9", rst: "d8" });
    expect(runChecks(d).map((w) => w.what)).toEqual([]);
    const p = program(d, bd);
    expect(p.left).toEqual([]);
    expect(p.code).toContain("screen_send(0x15, cols, 2);");
    expect(p.code).not.toMatch(/SPI\.transfer\(0x5C\)/i);
  });

  it("the Sharp screen on a Mega drives CS active high with MSB-first bytes and a software-reversed address", () => {
    const { d, bd } = rig("arduino-mega-2560-r3", "sharp-memory-lcd-144x168", { vin: "5v", gnd: "gnd1", sck: "d52", mosi: "d51", cs: "d10" });
    expect(runChecks(d).map((w) => w.what)).toEqual([]);
    const p = program(d, bd);
    expect(p.left).toEqual([]);
    expect(p.code).toContain("SPISettings(1000000, MSBFIRST, SPI_MODE0)");
    expect(p.code).toContain("screen_reverse");
    expect(p.code).not.toMatch(/\bDC\b|_dc/i);
    expect(p.code).toMatch(/digitalWrite\(\w+, HIGH\);\n\s+SPI\.transfer/);
  });

  it("the Sharp screen is left out on an Uno (RAM) and on a Pi's CE0 pin, each with its reason", () => {
    const uno = rig("arduino-uno-r3", "sharp-memory-lcd-144x168", { vin: "5v", gnd: "gnd1", sck: "d13", mosi: "d11", cs: "d10" });
    const plan = programPlan(uno.d, uno.bd, "en");
    expect(plan?.left.map((l) => l.reason)).toEqual([{ why: "sharpRam" }]);
    const pi = rig("raspberry-pi-5", "sharp-memory-lcd-144x168", { vin: "pin1", gnd: "pin6", sck: "pin23", mosi: "pin19", cs: "pin24" });
    expect(programPlan(pi.d, pi.bd, "en")?.left.map((l) => l.reason)).toEqual([{ why: "sharpCs" }]);
    const ok = rig("raspberry-pi-5", "sharp-memory-lcd-144x168", { vin: "pin1", gnd: "pin6", sck: "pin23", mosi: "pin19", cs: "pin22" });
    const p = program(ok.d, ok.bd);
    expect(p.left).toEqual([]);
    expect(p.code).toContain("max_speed_hz = 1000000");
  });
});

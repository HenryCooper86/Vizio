// Chinese warnings for the shared words and rules 1–5. Every Chinese message
// is called directly with sample values: it must say something, keep every
// name, label and figure it was given, differ from the English and leave no
// English words. Then the rule fixtures check the wiring end to end: the
// same warnings fire in both languages, and the Chinese keeps every number,
// pin label and part name the English has.

import { afterEach, describe, expect, it } from "vitest";
import { runChecks } from "../../checks/index";
import { analyzePower } from "../../checks/nets";
import { labelOn, partName } from "../../checks/rules/shared";
import type { RuleId, Warning } from "../../checks/types";
import type { Design } from "../../design/types";
import { getPart, setTestParts } from "../../parts/catalog";
import { defaultSettings, resolvePins } from "../../parts/types";
import { partText } from "../partText";
import { PART_TEXT_NAMES, strayEnglish } from "../testing";
import { RULE_FIXTURES } from "./fixtures";
import { missingGroundMessages } from "./missingGround";
import { motorOnPinMessages } from "./motorOnPin";
import { powerWrongPlaceMessages } from "./powerWrongPlace";
import { ma, sharedMessages, volts } from "./shared";
import { tooMuchCurrentMessages } from "./tooMuchCurrent";
import { voltageMismatchMessages } from "./voltageMismatch";

// ---------------------------------------------------------------------------
// Direct tests of every Chinese message.

/** Sample arguments, or arguments with the values the copy leaves out on purpose (a count stands for them). */
type Sample<A extends unknown[]> =
  | A
  /** `same`: the Chinese is the English on purpose (only figures, or a single name). */
  | { args: A; absent?: (string | number)[]; same?: true };
/** For each message: samples for a function, "text" for a plain string. */
type Cases<M> = {
  [K in keyof M]: M[K] extends (...args: infer A) => string ? Sample<A>[] : "text";
};

const P = sharedMessages.zh.possessive;
// Names as the checks give them: placed part names and "part 的 pin".
const UNO = "Arduino Uno R3";
const ESP = "ESP32 DevKitC";
const UNO_5V = P(UNO, "5V");
const UNO_D5 = P(UNO, "D5");
const ESP_IO18 = P(ESP, "IO18");
const MOTOR_M1 = P("TT gear motor", "M+");
const LIPO_PLUS = P("2S LiPo battery", "+");
const PACK_PLUS = P("4×AA battery pack", "+");
const SHIFTER = "Logic level shifter (4-channel)";
const MOD = "RDK X3 Module";
const U112 = { label: partText("zh", "rdk-x3-module").setting("u112").label, jumper: true };
const OWN = partText("zh", "rdk-x3-module").setting("supply").label;
const SW6 = partText("zh", "rdk-s100").setting("sw").label;
const CAM_BOARD = "RDK S100 Camera Expansion Board";
const JACK = P(CAM_BOARD, partText("zh", "rdk-s100-camera-board").port("jack"));
const GMSL2 = P(CAM_BOARD, partText("zh", "rdk-s100-camera-board").port("gmsl2"));
const GMSL_NOUN = partText("zh", "rdk-s100-camera-board").socketNoun("gmsl2")!;
const X5_USB = P("RDK X5", partText("zh", "rdk-x5").port("usb"));
const fig = (value: number, estimate = false) => ({ value, estimate });

const sharedCases: Cases<typeof sharedMessages.zh> = {
  aPart: "text",
  possessive: [[UNO, "D5"], ["左电机", "OUT1"]],
  list: [{ args: [["D5"]], same: true }, [["D5", "D6"]], { args: [["D5", "D6", "D7"], "or"], absent: ["or"] }],
  a: [[UNO]],
  the: [[UNO]],
  about: [[true]],
  range: [{ args: [fig(7), fig(12)], same: true }, [fig(7, true), fig(12)], [fig(7, true)], [undefined, fig(5.5)], []],
  v: [{ args: [fig(5)], same: true }, [fig(4.5, true)]],
  mA: [{ args: [fig(2500)], same: true }, [fig(120, true)]],
};

const motorCases: Cases<typeof motorOnPinMessages.zh> = {
  wiredStraight: [[[MOTOR_M1], [UNO_D5]], [[MOTOR_M1, P("TT gear motor", "M−")], [UNO_D5, P(UNO, "D6")]]],
  ioWhy: [["D5", fig(20)], ["D5", fig(40, true)], { args: ["D5"], absent: ["D5"] }],
  ioFix: [["L298N motor driver", "D5", 1, "M+"]],
  supplyWhyFrom: [[P("LM2596 buck converter", "OUT+"), fig(1500, true)], [P("LM2596 buck converter", "OUT+")]],
  supplyWhy: [[fig(1500, true)], []],
  supplyFix: [["L298N"]],
  outputWhat: [[P("L298N motor driver", "OUT1"), [UNO_D5]]],
  outputWhy: [["OUT1", "D5", UNO]],
  outputFixInput: [["D5", "IN1", "OUT1"]],
  outputFix: [["OUT1", P("SG90 micro servo", "Signal")]],
};

const groundCases: Cases<typeof missingGroundMessages.zh> = {
  what: [[UNO, ESP]],
  why: "text",
  fix: [[UNO, ESP]],
};

const voltageCases: Cases<typeof voltageMismatchMessages.zh> = {
  shifterOne: [[SHIFTER, "Echo", "IO23", 5, 3.3], [SHIFTER, "Echo", "IO23", 5, undefined]],
  shifterNamed: [[SHIFTER, "D1", ["RX (GPIO3)", "GPIO15 (pin 10)"], 5, 3.3], [SHIFTER, "D1", ["IO23", "IO22", "IO21"], 5, 3.3]],
  shifterPerPin: [[SHIFTER, "D1", 5, 3.3]],
  perLevelNamed: [
    [SHIFTER, "Echo", 5, [{ level: 3.3, pins: ["IO23"] }, { level: 1.8, pins: ["GPIO17 (pin 11)"] }]],
  ],
  perLevel: [[SHIFTER, "D1", 5, [3.3, 1.8]]],
  pinsOnBoards: [
    [[ESP, "Raspberry Pi 5", "RDK X5"]],
    { args: [[ESP, "Raspberry Pi 5", "RDK X5", "RDK X3"]], absent: ["RDK X5", "RDK X3"] },
  ],
  boardWhat: [
    [P(UNO, "D1"), ESP_IO18, fig(5), [ESP]],
    { args: [P(UNO, "D1"), ESP_IO18, fig(5, true), [ESP, MOD]], absent: [ESP, MOD] },
  ],
  boardWhy: [
    [false, [ESP], [], fig(5)],
    [true, [ESP], [MOD], fig(5)],
    [true, [], [MOD], fig(3.3, true)],
    { args: [true, [ESP, "Raspberry Pi 5"], [MOD], fig(5)], absent: [ESP, "Raspberry Pi 5", MOD] },
  ],
  sendsMixed: [[P("HC-SR04 ultrasonic sensor", "Echo"), fig(5), [P(ESP, "IO23")], [P(MOD, "GPIO17 (pin 11)")]]],
  sends: [[P("HC-SR04 ultrasonic sensor", "Echo"), fig(5), [P(ESP, "IO23")], false], [P(UNO, "D1"), fig(5, true), [P(ESP, "IO23"), P(ESP, "IO22")], true]],
  why: [[false, "IO23", [ESP]], [true, undefined, [ESP, MOD]]],
};

const wrongPlaceCases: Cases<typeof powerWrongPlaceMessages.zh> = {
  movePin: [["Signal", "V+", fig(4.8), fig(6)]],
  buck: [["LM2596 buck converter", 5, "+", "IN+", "OUT+", "VCC"]],
  moveTo: [[P(ESP, "5V"), fig(5)]],
  useBatteries: [[["6×AA battery pack", "2S LiPo battery"]]],
  useSupply: [[fig(12), fig(20)]],
  shortWhat: [[LIPO_PLUS, P("2S LiPo battery", "−")]],
  shortWhy: "text",
  shortFix: "text",
  signalWhat: [
    [PACK_PLUS, [P(UNO, "D3")], { reserved: false }],
    [PACK_PLUS, [P(UNO, "D3"), P(UNO, "D4")], { reserved: false }],
    [PACK_PLUS, [P(UNO, "AREF")], { reserved: true }],
    [PACK_PLUS, [P(UNO, "AREF"), P(UNO, "IOREF")], { reserved: true }],
    [PACK_PLUS, [P("RDK S100", "UART2_TX (pin 8, off)")], { reserved: false, switched: SW6 }],
  ],
  signalWhy: [[false, false, [UNO]], [true, false, [UNO]], [true, true, [UNO, ESP]]],
  signalFix: [["D3"]],
  highWhat: [
    [LIPO_PLUS, true, fig(8.4), [UNO_5V], fig(5.5)],
    [LIPO_PLUS, false, fig(8.4, true), [P("HC-SR04 ultrasonic sensor", "VCC"), P("HC-SR04 ultrasonic sensor 2", "VCC")]],
  ],
  highWhy: [[false, [UNO]], [true, [UNO, ESP]]],
  highFix: [["VCC", fig(4.5), fig(5.5)]],
  tiedItem: [[UNO_5V, fig(5)]],
  tiedOthers: [[2]],
  tiedWhat: [[false, [`${UNO_5V}（5 V）`, `${PACK_PLUS}（4.8 V）`]], [true, [UNO_5V, PACK_PLUS, "另外 2 个"]]],
  tiedWhy: [[false, [UNO, "4×AA battery pack"]], [true]],
  tiedFix: [
    [[{ cable: false, name: UNO_5V }, { cable: false, name: PACK_PLUS }]],
    [[{ cable: true, name: X5_USB }, { cable: true, name: P("RDK X5 2", partText("zh", "rdk-x5").port("usb")) }]],
    [[{ cable: true, name: X5_USB }, { cable: false, name: PACK_PLUS }]],
  ],
  tiedFixAll: [[false], [true]],
  backWhat: [[P(MOD, "5V (pin 2)"), P("LM2596 buck converter", "OUT+"), MOD, "DC+"]],
  backWhySetting: [[MOD, "5V (pin 2)", "DC+", U112], [MOD, "5V (pin 2)", "DC+", { label: OWN, jumper: false }]],
  backWhy: [[UNO, "5V", "VIN", 5]],
  backFix: [[UNO, P(UNO, "VIN"), P("LM2596 buck converter", "OUT+")]],
  ownWhat: [
    { args: [MOD, U112, { own: OWN }], absent: [OWN] },
    { args: [MOD, U112, { pin: "DC+", pinName: P(MOD, "DC+") }], absent: [P(MOD, "DC+")] },
  ],
  ownWhy: [
    [U112, { own: OWN }],
    { args: [U112, { pin: "DC+", pinName: P(MOD, "DC+") }], absent: [P(MOD, "DC+")] },
    [{ label: OWN, jumper: false }, { own: OWN }],
  ],
  ownFix: [
    { args: [U112, { own: OWN }], absent: [] },
    { args: [U112, { pin: "DC+", pinName: P(MOD, "DC+") }], absent: ["DC+"] },
    [{ label: OWN, jumper: false }, { own: OWN }],
  ],
  lowWhat: [[PACK_PLUS, fig(6), [P(UNO, "VIN")], fig(7)], [P(ESP, "3V3"), fig(3.3), [P("HC-SR04 ultrasonic sensor", "VCC"), P("HC-SR04 ultrasonic sensor 2", "VCC")], fig(4.5, true)]],
  lowWhy: [[[UNO]]],
  swapWhat: [[SHIFTER, fig(5), fig(3.3)]],
  swapWhy: [[SHIFTER, fig(3.3)]],
  swapFix: [[UNO_5V, P(ESP, "3V3")]],
};

const currentCases: Cases<typeof tooMuchCurrentMessages.zh> = {
  feedFix: [
    [{ feed: P("Bus Servo Adapter (A)", "DC+"), ground: "DC−", total: fig(5400), parts: ["STS3215 bus servo", "STS3215 bus servo 2"], via: "DC+" }],
    {
      args: [{ feed: P("Bus Servo Adapter (A)", "DC+"), pack: "2S LiPo battery", total: fig(2700), parts: ["STS3215 bus servo"], via: "DC+" }],
      absent: [2700],
    },
    {
      args: [{ feed: P("Bus Servo Adapter (A)", "DC+"), total: fig(8100, true), parts: ["STS3215 bus servo", "STS3215 bus servo 2", "STS3215 bus servo 3"], via: "DC+" }],
      absent: ["STS3215 bus servo", "STS3215 bus servo 2", "STS3215 bus servo 3"],
    },
  ],
  handoverFix: [[12, JACK]],
  plugFix: [[12, fig(1200), JACK]],
  socketWhat: [["Intel RealSense Depth Camera D457", fig(600), GMSL2]],
  socketWhy: [[GMSL_NOUN.kind, fig(550)]],
  socketFix: [[GMSL_NOUN.kind, GMSL_NOUN.takes, fig(550)], [partText("zh", "rdk-s100-camera-board").port("jack"), undefined, fig(550, true)]],
  what: [
    [{ source: UNO_5V, sourceLabel: "5V", loads: [P("SG90 micro servo", "V+")], rails: [], ownRails: true, stalls: true, total: fig(825, true) }],
    [{ source: UNO_5V, sourceLabel: "5V", loads: [P("SG90 micro servo", "V+"), P("SG90 micro servo 2", "V+")], rails: [], ownRails: true, stalls: false, total: fig(1650, true) }],
    {
      args: [{ source: UNO_5V, sourceLabel: "5V", loads: ["a", "b", "c"], rails: ["3.3V"], ownRails: true, stalls: false, total: fig(170, true) }],
      absent: ["a", "b", "c"],
    },
    {
      args: [{ source: P("LM2596 buck converter", "OUT+"), sourceLabel: "OUT+", loads: ["a", "b", "c"], rails: [P(UNO, "3.3V")], ownRails: false, stalls: false, total: fig(170) }],
      absent: ["a", "b", "c"],
    },
    { args: [{ source: LIPO_PLUS, sourceLabel: "+", loads: ["a", "b", "c"], rails: [], ownRails: true, stalls: false, total: fig(8100, true) }], absent: ["a", "b", "c", "+"] },
  ],
  why: [
    [{ source: UNO_5V, budget: fig(400, true), rails: [], ownRails: true, may: true, board: UNO }],
    [{ source: UNO_5V, budget: fig(120, true), rails: ["3.3V"], ownRails: true, may: true, board: UNO }],
    [{ source: P("LM2596 buck converter", "OUT+"), budget: fig(60), rails: [P(UNO, "3.3V"), P(ESP, "3V3")], ownRails: false, may: false, board: "LM2596 buck converter" }],
  ],
  groundOf: [[UNO]],
  ownSupplyFix: [
    [["RDK X3"], fig(2500, true), P("LM2596 buck converter", "OUT−")],
    { args: [["SG90 micro servo", "SG90 micro servo 2", "MG996R servo"], fig(3000, true), P(UNO, "GND")], absent: ["SG90 micro servo", "SG90 micro servo 2", "MG996R servo"] },
  ],
  secondPackFix: [[["SG90 micro servo"], "4×AA battery pack", P("4×AA battery pack", "−")]],
  ownPackFix: [[["SG90 micro servo", "SG90 micro servo 2"], "6×AA battery pack", P(UNO, "GND")]],
};

/** Every string and number in the arguments, however deep. */
function valuesOf(x: unknown, out: (string | number)[] = []): (string | number)[] {
  if (typeof x === "string" || typeof x === "number") out.push(x);
  else if (Array.isArray(x)) for (const y of x) valuesOf(y, out);
  else if (x && typeof x === "object") for (const y of Object.values(x)) valuesOf(y, out);
  return out;
}

/** A number appears as the copy writes it: 3.3, 2,500. */
const shows = (text: string, v: string | number) =>
  typeof v === "string" ? text.includes(v) : [String(v), volts(v), ma(v)].some((s) => text.includes(s));

function checkModule<M extends object>(name: string, en: M, zh: M, cases: Cases<M>) {
  describe(`${name}: every Chinese message`, () => {
    it("has samples", () => {
      expect(Object.keys(cases).sort()).toEqual(Object.keys(zh).sort());
    });
    for (const key of Object.keys(zh) as (keyof M & string)[]) {
      const c = cases[key] as "text" | Sample<unknown[]>[];
      it(key, () => {
        const z = zh[key] as unknown;
        const e = en[key] as unknown;
        if (c === "text") {
          expect(typeof z).toBe("string");
          expect((z as string).length).toBeGreaterThan(0);
          expect(z).not.toBe(e);
          expect(strayEnglish(z as string), z as string).toEqual([]);
          return;
        }
        expect(c.length).toBeGreaterThan(0);
        for (const sample of c) {
          const { args, absent = [], same = false } = Array.isArray(sample)
            ? { args: sample }
            : sample;
          const out = (z as (...a: unknown[]) => string)(...args);
          const label = `${key}(${JSON.stringify(args)}) → ${out}`;
          expect(out.length, label).toBeGreaterThan(0);
          const english = (e as (...a: unknown[]) => string)(...args);
          if (same) expect(out, label).toBe(english);
          else expect(out, label).not.toBe(english);
          expect(strayEnglish(out, PART_TEXT_NAMES), label).toEqual([]);
          for (const v of valuesOf(args))
            if (!absent.includes(v)) expect(shows(out, v), `${label} keeps ${v}`).toBe(true);
        }
      });
    }
  });
}

checkModule("shared", sharedMessages.en, sharedMessages.zh, sharedCases);
checkModule("motor-on-pin", motorOnPinMessages.en, motorOnPinMessages.zh, motorCases);
checkModule("voltage-mismatch", voltageMismatchMessages.en, voltageMismatchMessages.zh, voltageCases);
checkModule("power-wrong-place", powerWrongPlaceMessages.en, powerWrongPlaceMessages.zh, wrongPlaceCases);
checkModule("too-much-current", tooMuchCurrentMessages.en, tooMuchCurrentMessages.zh, currentCases);
checkModule("missing-ground", missingGroundMessages.en, missingGroundMessages.zh, groundCases);

describe("Chinese hedges and verdicts (fix round 1)", () => {
  const vm = voltageMismatchMessages.zh;
  it("sendsMixed names each group beside its own verdict", () => {
    const a = P(ESP, "IO23");
    const b = P(ESP, "IO22");
    const c = P(MOD, "GPIO17 (pin 11)");
    const out = vm.sendsMixed(P("HC-SR04 ultrasonic sensor", "Echo"), fig(5), [a, b], [c]);
    const firm = sharedMessages.zh.list([a, b]);
    expect(out).toContain(`${firm}（承受不了 5 V）`);
    expect(out).toContain(`${c}（可能`);
    expect(out).not.toMatch(/前者|后者/);
    // One 和, inside the firm list: the two groups never run together.
    expect(out.match(/和/g) ?? []).toHaveLength(1);
  });

  it("estimates drop 只能, as the English drops \"only\"", () => {
    expect(motorOnPinMessages.zh.ioWhy("D5", fig(40, true))).toContain("约能提供 40 mA");
    expect(motorOnPinMessages.zh.ioWhy("D5", fig(40, true))).not.toContain("只能");
    expect(motorOnPinMessages.zh.ioWhy("D5", fig(20))).toContain("只能提供 20 mA");
    const why = (estimate: boolean) =>
      tooMuchCurrentMessages.zh.why({ source: UNO_5V, budget: fig(400, estimate), rails: [], ownRails: true, may: estimate, board: UNO });
    expect(why(true)).toContain("大约能提供 400 mA");
    expect(why(true)).not.toContain("只能");
    expect(why(false)).toContain("只能提供 400 mA");
  });

  it("a fed-back regulator can be damaged (可能会), not surely", () => {
    expect(powerWrongPlaceMessages.zh.backWhy(UNO, "5V", "VIN", 5)).toContain("可能会损坏");
  });

  it("instructions read as instructions", () => {
    const pw = powerWrongPlaceMessages.zh;
    expect(pw.tiedFix([{ cable: false, name: UNO_5V }])).toMatch(/^只用一个电源给这些元件供电：/);
    expect(pw.tiedFixAll(true)).toMatch(/^只用一个电源给这些元件供电：/);
    expect(pw.backFix(UNO, P(UNO, "VIN"), P("LM2596 buck converter", "OUT+"))).toMatch(/^只用一种方式给 Arduino Uno R3 供电：/);
    expect(pw.ownWhat(MOD, U112, { own: OWN })).toMatch(/^RDK X3 Module 插着跳线帽（“U112 已插跳线帽”已打开），/);
  });
});

describe("Chinese naming", () => {
  it("joins with 、 and 和 (或), spaced next to Latin names only", () => {
    const zh = sharedMessages.zh;
    expect(zh.list(["D5", "D6", "D7"])).toBe("D5、D6 和 D7");
    expect(zh.list(["D5", "D6"], "or")).toBe("D5 或 D6");
    expect(zh.list(["左电机", "右电机"])).toBe("左电机和右电机");
    expect(zh.possessive(UNO, "D5")).toBe("Arduino Uno R3 的 D5");
    expect(zh.possessive("左电机", "M+")).toBe("左电机的 M+");
  });

  it("a part that can't be found is 某个元件, and A part in English", () => {
    const design = RULE_FIXTURES[0].build();
    const ctx = { design, nets: [], power: analyzePower(design, []) };
    expect(partName({ ...ctx, lang: "zh" }, "no-such-part")).toBe("某个元件");
    expect(partName({ ...ctx, lang: "en" }, "no-such-part")).toBe("A part");
    expect(labelOn({ ...ctx, lang: "zh" }, "no-such-part", "D5")).toBe("某个元件的 D5");
  });
});

// ---------------------------------------------------------------------------
// The rule fixtures, end to end.

const RULES_1_TO_5: RuleId[] = [
  "motor-on-pin",
  "voltage-mismatch",
  "power-wrong-place",
  "too-much-current",
  "missing-ground",
];

const shape = (w: Warning) => ({
  id: w.id,
  rule: w.rule,
  severity: w.severity,
  parts: w.parts,
  wires: w.wires,
  estimate: w.estimate,
});

/** Placed parts' names, and their pins' labels as the design has them set. */
function namesIn(d: Design): { parts: string[]; labels: string[] } {
  const labels = new Set<string>();
  for (const p of d.parts) {
    const def = getPart(p.type);
    if (!def) continue;
    for (const pin of resolvePins(def, { ...defaultSettings(def), ...p.settings })) labels.add(pin.label);
  }
  return { parts: d.parts.map((p) => p.name), labels: [...labels] };
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const standsIn = (text: string, word: string) =>
  new RegExp(`(?<![A-Za-z0-9])${escape(word)}(?![A-Za-z0-9])`).test(text);
// Pin labels worth tracking: ones with a digit or a sign, or all capitals
// (GND, VCC, OUT1). Labels that are English words (Signal, Echo) are names
// too, but "Signal pins" in a sentence isn't the label.
const labelLike = (l: string) => /[0-9+−]/.test(l) || /^[A-Z][A-Z0-9_]+$/.test(l);

/** The facts in an English field that its Chinese must keep. */
function facts(text: string, d: Design): string[] {
  const { parts, labels } = namesIn(d);
  const out = new Set<string>(text.match(/\d+(?:[.,]\d+)*/g) ?? []);
  for (const n of parts) if (text.includes(n)) out.add(n);
  for (const l of labels) if (labelLike(l) && standsIn(text, l)) out.add(l);
  return [...out];
}

describe("rules 1–5 in Chinese, end to end", () => {
  afterEach(() => setTestParts(null));

  for (const f of RULE_FIXTURES.filter((x) => RULES_1_TO_5.includes(x.rule))) {
    it(f.name, () => {
      setTestParts(f.testParts ?? null);
      const d = f.build();
      const en = runChecks(d);
      const zh = runChecks(d, "zh");
      // The fixture still reaches its branch.
      const mine = en.filter((w) => w.rule === f.rule);
      expect(
        mine.some((w) => [w.what, w.why, w.fix].some((t) => t.includes(f.says))),
        `${f.name}: ${JSON.stringify(mine.map((w) => [w.what, w.why, w.fix]))}`,
      ).toBe(true);
      // Language never changes which warnings fire, or anything but words.
      expect(zh.map(shape)).toEqual(en.map(shape));
      const extra = [...PART_TEXT_NAMES, ...namesIn(d).parts, ...namesIn(d).labels];
      en.forEach((e, i) => {
        if (!RULES_1_TO_5.includes(e.rule)) return;
        const z = zh[i];
        for (const field of ["what", "why", "fix"] as const) {
          const label = `${e.rule} ${field}: ${e[field]} | ${z[field]}`;
          expect(z[field], label).not.toBe(e[field]);
          expect(strayEnglish(z[field], extra), label).toEqual([]);
          for (const fact of facts(e[field], d)) expect(z[field].includes(fact), `${label} keeps ${fact}`).toBe(true);
          // The hedges carry over: an estimate, a "may", a ceiling.
          if (/\babout\b/.test(e[field])) expect(z[field], `${label}: about → 约`).toContain("约");
          if (/\b(may|might)\b/.test(e[field])) expect(z[field], `${label}: may → 可能`).toContain("可能");
          if (/\bup to\b/.test(e[field])) expect(z[field], `${label}: up to → 最高/最多/高达`).toMatch(/最高|最多|高达/);
        }
      });
    });
  }

  it("covers every rule 1–5", () => {
    const covered = new Set(RULE_FIXTURES.map((f) => f.rule));
    for (const r of RULES_1_TO_5) expect(covered.has(r), r).toBe(true);
  });
});

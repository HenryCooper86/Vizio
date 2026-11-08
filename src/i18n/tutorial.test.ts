// The tutorial's step copy in Chinese. Every Chinese message is called
// directly with sample values; then every step, in the desktop,
// library-shown and touch variants, is read in Chinese: no English words,
// and the same catalog part names and pin labels as the English.

import { describe, expect, it } from "vitest";
import { runChecks } from "../checks";
import type { Warning } from "../checks/types";
import { addPart, addWire } from "../design/commands";
import { newDesign } from "../design/schema";
import type { Design } from "../design/types";
import { getPart } from "../parts/catalog";
import { resolvePins } from "../parts/types";
import { TOUR_BOARD, TOUR_SENSOR, tourCopy, tourState, type TourCopy } from "../tutorial/steps";
import { checkModule, type Cases } from "./checks/messageTests";
import { PART_TEXT_NAMES, strayEnglish } from "./testing";
import { tutorialMessages } from "./tutorial";
import { UI } from "./ui";

const EXTRA = [...PART_TEXT_NAMES, "Vizio"];
const BOARD = getPart(TOUR_BOARD)!.name;
const SENSOR = getPart(TOUR_SENSOR)!.name;
const label = (type: string, pin: string) => resolvePins(getPart(type)!, {}).find((p) => p.id === pin)!.label;

const cases: Cases<typeof tutorialMessages.zh> = {
  wrongWire: [["Trig", "D8"]],
  boardTitle: "text",
  boardBody: [[BOARD]],
  boardBodyLibrary: [[BOARD]],
  sensorTitle: "text",
  sensorBody: [[SENSOR]],
  sensorBodyLibrary: [[SENSOR]],
  powerTitle: "text",
  powerBody: [[SENSOR, "VCC", BOARD, "5V"]],
  powerBodyTouch: [[SENSOR, "VCC", BOARD, "5V"]],
  signalsTitle: "text",
  signalsBody: [["Trig", "D9", "Echo", "D10"]],
  signalsBodyTouch: [["Trig", "D9", "Echo", "D10"]],
  groundTitle: "text",
  quote: [["HC-SR04 ultrasonic sensor 还需要连接：GND。", "把 GND 连接到一个 GND 引脚。"]],
  gndMissing: [[SENSOR, "GND"]],
  noticed: [["HC-SR04 ultrasonic sensor 还需要连接：GND。"]],
  oneMore: [["示例问题。示例做法。"]],
  noticedPlain: "text",
  pinsTitle: "text",
  pinsBody: "text",
  doneTitle: "text",
  doneBody: "text",
  showStep: "text",
  hideStep: "text",
};

checkModule("tutorial", tutorialMessages.en, tutorialMessages.zh, cases, ["Vizio"]);

const at = { x: 0, y: 0 };
function wire(d: Design, a: [string, string], b: [string, string]): Design {
  const r = addWire(d, { part: a[0], pin: a[1] }, { part: b[0], pin: b[1] });
  expect(r.wireId).not.toBeNull();
  return r.design;
}

/** The tutorial design at each step, with the warnings the app would pass. */
function steps(): { name: string; d: Design; warnings: Warning[]; next?: boolean }[] {
  const empty = newDesign("我的第一个机器人");
  const u = addPart(empty, TOUR_BOARD, at);
  const uno = u.partId!;
  const s = addPart(u.design, TOUR_SENSOR, at);
  const sen = s.partId!;
  const power = s.design;
  const signals = wire(power, [sen, "vcc"], [uno, "5v"]);
  const half = wire(signals, [sen, "trig"], [uno, "d9"]);
  const ground = wire(half, [sen, "echo"], [uno, "d10"]);
  const wrong = wire(half, [sen, "echo"], [uno, "d8"]);
  const pins = wire(ground, [sen, "gnd"], [uno, "gnd1"]);
  const other: Warning = {
    ...runChecks(ground, "zh")[0]!,
    id: "x:y",
    rule: "too-much-current",
    severity: "problem",
    what: "示例问题。",
    fix: "示例做法。",
    parts: [uno],
  };
  return [
    { name: "board", d: empty, warnings: [] },
    { name: "sensor", d: u.design, warnings: [] },
    { name: "power", d: power, warnings: runChecks(power, "zh") },
    { name: "signals", d: signals, warnings: runChecks(signals, "zh") },
    { name: "signals, a wrong wire", d: wrong, warnings: runChecks(wrong, "zh") },
    { name: "ground, the warning", d: ground, warnings: runChecks(ground, "zh") },
    { name: "ground, no warning yet", d: ground, warnings: [] },
    { name: "ground, another warning", d: pins, warnings: [other] },
    { name: "pins", d: pins, warnings: [] },
    { name: "done", d: pins, warnings: [], next: true },
  ];
}

const VARIANTS = [{}, { libraryShown: true }, { touch: true }];
const text = (c: TourCopy) => [c.title, c.body, c.hint ?? ""].join(" ");
const NAMES = [BOARD, SENSOR];
const LABELS = [
  ...new Set([
    ...resolvePins(getPart(TOUR_BOARD)!, {}).map((p) => p.label),
    ...resolvePins(getPart(TOUR_SENSOR)!, {}).map((p) => p.label),
  ]),
];
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const stands = (t: string, w: string) => new RegExp(`(?<![A-Za-z0-9])${escape(w)}(?![A-Za-z0-9])`).test(t);

describe("tutorial copy in Chinese, every step", () => {
  for (const step of steps())
    for (const opts of VARIANTS)
      it(`${step.name} ${JSON.stringify(opts)}`, () => {
        const st = tourState(step.d, step.warnings, step.next ?? false);
        const zh = tourCopy(st, step.d, step.warnings, { ...opts, lang: "zh" });
        const en = tourCopy(st, step.d, step.warnings, opts);
        const t = text(zh);
        expect(zh.title).not.toBe(en.title);
        expect(zh.body).not.toBe(en.body);
        expect(zh.hint === null).toBe(en.hint === null);
        expect(strayEnglish(t, EXTRA), t).toEqual([]);
        // Part names and pin labels as the catalog has them, wherever the English names them.
        for (const n of NAMES) if (text(en).includes(n)) expect(t, n).toContain(n);
        // Labels that are English words ("Echo") name the pin only in the English's pin slots.
        for (const l of LABELS)
          if (stands(text(en), l) && !["Echo", "Trig"].includes(l)) expect(stands(t, l), `${l}: ${t}`).toBe(true);
      });

  it("signals keep the sensor's Trig and Echo labels", () => {
    const [, , , signals] = steps();
    const st = tourState(signals.d, signals.warnings, false);
    for (const opts of VARIANTS) {
      const body = tourCopy(st, signals.d, signals.warnings, { ...opts, lang: "zh" }).body;
      for (const l of [
        label(TOUR_SENSOR, "trig"),
        label(TOUR_SENSOR, "echo"),
        label(TOUR_BOARD, "d9"),
        label(TOUR_BOARD, "d10"),
      ])
        expect(body).toContain(l);
    }
  });

  it("a wrong wire's hint names both pins", () => {
    const wrong = steps()[4];
    const st = tourState(wrong.d, wrong.warnings, false);
    const hint = tourCopy(st, wrong.d, wrong.warnings, { lang: "zh" }).hint!;
    expect(hint).toBe(tutorialMessages.zh.wrongWire(st.wrongWire!.from, st.wrongWire!.to));
    expect(hint).toContain("Echo");
    expect(hint).toContain("D8");
  });

  it("quotes the GND warning in Chinese, its what and fix with no space between", () => {
    const g = steps()[5];
    const st = tourState(g.d, g.warnings, false);
    const w = g.warnings.find((x) => x.rule === "unfinished")!;
    const body = tourCopy(st, g.d, g.warnings, { lang: "zh" }).body;
    expect(body).toContain(`${w.what}${w.fix}`);
    expect(body).toContain("GND");
    const other = steps()[7];
    const ob = tourCopy(tourState(other.d, other.warnings, false), other.d, other.warnings, { lang: "zh" }).body;
    expect(ob).toContain("示例问题。示例做法。");
  });

  it("names the buttons as the Chinese interface labels them", () => {
    const [board] = steps();
    const st = tourState(board.d, [], false);
    expect(tourCopy(st, board.d, [], { lang: "zh" }).body).toContain(`“${UI.zh.topBar.parts}”`);
    expect(tourCopy(st, board.d, [], { lang: "zh", libraryShown: true }).body).toContain("元件库");
    const done = tourCopy(tourState(board.d, [], true), board.d, [], { lang: "zh" }).body;
    for (const b of [UI.zh.exportMenu.export, UI.zh.topBar.share, UI.zh.topBar.designs])
      expect(done).toContain(`“${b}”`);
  });

  it("English is unchanged when asked for by name", () => {
    for (const step of steps())
      for (const opts of VARIANTS) {
        const st = tourState(step.d, step.warnings, step.next ?? false);
        expect(tourCopy(st, step.d, step.warnings, { ...opts, lang: "en" })).toEqual(
          tourCopy(st, step.d, step.warnings, opts),
        );
      }
  });
});

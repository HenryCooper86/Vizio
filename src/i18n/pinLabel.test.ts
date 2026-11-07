// Pin labels in the maker's language: the printed label stays, and only the
// notes Vizio itself added ("(pin 5, off)", "DC jack", "Servo 1", "Signal")
// are said in Chinese. Wrong pin data is the worst bug this app can have, so
// every catalog label is checked for a lost number, a lost "off" or an
// altered printed name.

import { act, fireEvent, render } from "@testing-library/react";
import { createElement, type FunctionComponent } from "react";
import { afterEach, describe, expect, it } from "vitest";
import App from "../App";
import { runChecks } from "../checks";
import { analyzePower, buildNets } from "../checks/nets";
import { freePins as freeBoardPins } from "../checks/rules/shared";
import { builder } from "../checks/testing";
import type { Design } from "../design/types";
import { allParts, setTestParts } from "../parts/catalog";
import { resolvePins } from "../parts/types";
import { freePins, pinTable } from "../tables/pinTable";
import { tourCopy, tourState } from "../tutorial/steps";
import { RULE_FIXTURES } from "./checks/fixtures";
import type { Lang } from "./lang";
import { LangProvider } from "./LangProvider";
import { pinLabelText } from "./partText";
import { PART_TEXT_NAMES, settingVariants, strayEnglish } from "./testing";

// Vizio's notes, found here independently of pinLabelText: a header
// position at the end, a socket or plug name at the start, or the whole label.
const SUFFIX = / \((?:pin \d+(?:, off)?|MCU \d+)\)$/;
const PREFIX = /^(?:DC jack|DC plug|Servo \d+|Bus \d+) /;
const WHOLE = /^Signal$/;

/** The label as printed on the board: the label with Vizio's note removed. */
const printed = (label: string) => label.replace(SUFFIX, "").replace(PREFIX, "").replace(WHOLE, "");
const annotated = (label: string) => SUFFIX.test(label) || PREFIX.test(label) || WHOLE.test(label);

/** Every pin label in the catalog, across each part's setting variants. */
function catalogLabels(): { part: string; label: string }[] {
  const seen = new Set<string>();
  const out: { part: string; label: string }[] = [];
  for (const part of allParts())
    for (const v of settingVariants(part))
      for (const pin of resolvePins(part, v)) {
        const key = `${part.id}\0${pin.label}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ part: part.id, label: pin.label });
      }
  return out;
}

describe("pinLabelText over every catalog pin", () => {
  const labels = catalogLabels();

  it("covers the annotated labels", () => {
    // Part and label pairs: "GND (pin 6)" on the Pi 5 and on the RDK X5 count twice.
    expect(labels.filter((l) => annotated(l.label)).length).toBeGreaterThanOrEqual(276);
  });

  it("English is the label itself", () => {
    for (const { label } of labels) expect(pinLabelText("en", label)).toBe(label);
  });

  it("Chinese keeps every number, every printed token and the off, and leaves no English", () => {
    for (const { part, label } of labels) {
      const zh = pinLabelText("zh", label);
      const where = `${part}: ${label} → ${zh}`;
      // Only a label with a note changes.
      expect(zh !== label, where).toBe(annotated(label));
      for (const n of label.match(/\d+/g) ?? []) expect(zh, `${where} keeps ${n}`).toContain(n);
      const print = printed(label);
      for (const token of print.split(/\s+/).filter(Boolean)) expect(zh, `${where} keeps ${token}`).toContain(token);
      // The printed part stands whole where it stood.
      if (SUFFIX.test(label)) expect(zh.startsWith(print), where).toBe(true);
      if (PREFIX.test(label)) expect(zh.endsWith(print), where).toBe(true);
      expect(zh.includes("关"), where).toBe(label.includes(", off"));
      // What Chinese adds has no English (MCU stays, as the board's chip name).
      const note = print ? zh.replace(print, " ") : zh;
      expect(strayEnglish(note, PART_TEXT_NAMES), where).toEqual([]);
      expect(strayEnglish(zh), where).toEqual([]);
    }
  });
});

describe("pinLabelText: exact forms", () => {
  const cases: [string, string][] = [
    ["GP0 (pin 1)", "GP0（1 脚）"],
    ["3V3(OUT) (pin 36)", "3V3(OUT)（36 脚）"],
    ["I2C5_SCL (pin 5, off)", "I2C5_SCL（5 脚，关）"],
    ["GPIO_MCU_36 (MCU 11)", "GPIO_MCU_36（MCU 11 脚）"],
    ["DC jack +", "DC 插座 +"],
    ["DC plug −", "DC 插头 −"],
    ["Servo 1 G", "舵机 1 G"],
    ["Bus 2 Vcc", "总线 2 Vcc"],
    ["Signal", "信号"],
    ["Trig", "Trig"],
    ["D9", "D9"],
    ["SVP (GPIO36)", "SVP (GPIO36)"],
    ["J25 12V", "J25 12V"],
  ];
  for (const [en, zh] of cases)
    it(`${en} → ${zh}`, () => {
      expect(pinLabelText("zh", en)).toBe(zh);
      expect(pinLabelText("en", en)).toBe(en);
    });
});

/** The whole app in Chinese, opened on `design`. */
function zhApp(design: Design) {
  const props: Parameters<typeof App>[0] = {
    getHash: () => "",
    clearHash: () => {},
    store: { saveDesign: () => ({ ok: true as const }) },
    initial: design,
  };
  // App's own props, not React's attributes (this file has no JSX).
  const app = createElement(App as FunctionComponent<typeof props>, props);
  return render(createElement(LangProvider, { initial: "zh", children: app }));
}

describe("annotated pins in the app", () => {
  afterEach(() => setTestParts(null));

  it("a Chinese card for an S100 pin its switch leaves unconnected says （N 脚，关）", () => {
    const b = builder();
    const s100 = b.add("rdk-s100");
    const { container } = zhApp(b.design);
    const pin = container.querySelector(`[data-pin="${s100}:pin8"]`)!;
    // As shipped, SW6 connects I2C5, so UART2's pin 8 is not connected.
    expect(pin.getAttribute("aria-label")).toContain("UART2_TX（8 脚，关）");
    act(() => {
      fireEvent.pointerDown(pin, { clientX: 300, clientY: 300, pointerId: 1, button: 0, isPrimary: true });
      fireEvent.pointerUp(pin, { clientX: 300, clientY: 300, pointerId: 1, button: 0, isPrimary: true });
    });
    const card = container.querySelector(".selection-card")!;
    expect(card.textContent).toContain("UART2_TX（8 脚，关）");
    expect(card.textContent).not.toContain("(pin");
  });

  it("the touch hint for a waiting S100 pin says （N 脚，关） in Chinese", () => {
    const b = builder();
    const s100 = b.add("rdk-s100");
    const { container } = zhApp(b.design);
    const touch = { clientX: 300, clientY: 300, pointerId: 1, pointerType: "touch", button: 0, isPrimary: true };
    act(() => {
      fireEvent.pointerDown(container.querySelector(`[data-pin="${s100}:pin8"]`)!, touch);
      fireEvent.pointerUp(container.querySelector("svg[data-canvas]")!, touch);
    });
    const hint = document.querySelector("[data-wire-hint]")!;
    expect(hint.textContent).toContain("RDK S100 · UART2_TX（8 脚，关）");
    expect(hint.textContent).not.toContain("(pin");
  });

  it("the tutorial's wrong-wire hint names an annotated pin in Chinese; the English is unchanged", () => {
    const b = builder();
    b.add("arduino-uno-r3");
    const hc = b.add("hc-sr04");
    const pico = b.add("pi-pico-2");
    b.wire([hc, "trig"], [pico, "pin1"]);
    const d = b.design;
    const warnings = runChecks(d);
    const s = tourState(d, warnings, false);
    expect(s.wrongWire).toMatchObject({ from: "Trig", to: "GP0 (pin 1)" });
    expect(tourCopy(s, d, warnings).hint).toContain("GP0 (pin 1)");
    const zh = tourCopy(s, d, runChecks(d, "zh"), { lang: "zh" }).hint!;
    expect(zh).toContain("GP0（1 脚）");
    expect(zh).not.toContain("(pin");
  });

  const warningsFor = (name: string, lang: Lang) => {
    const f = RULE_FIXTURES.find((x) => x.name === name)!;
    expect(f, name).toBeTruthy();
    setTestParts(f.testParts ?? null);
    return runChecks(f.build(), lang).filter((w) => w.rule === f.rule);
  };
  const text = (ws: { what: string; why: string; fix: string }[]) => ws.map((w) => [w.what, w.why, w.fix].join(" ")).join(" ");

  it("a Chinese warning names an S100 pin in Chinese; the English is unchanged", () => {
    const name = "a part on an S100 pin its switch leaves unconnected";
    const en = text(warningsFor(name, "en"));
    const zh = text(warningsFor(name, "zh"));
    // The warning names the pin as the switch's other position connects it.
    expect(en).toContain("UART2_RX (pin 10) on RDK S100 isn't connected");
    expect(zh).toContain("RDK S100 的 UART2_RX（10 脚）没有接通");
    expect(zh).not.toContain("(pin");
  });

  it("a Chinese warning names an RDK X3 Module pin in Chinese; the English is unchanged", () => {
    const name = "an X3 Module on DC+ with U112 fitted and a supply on its 5V";
    const en = text(warningsFor(name, "en"));
    const zh = text(warningsFor(name, "zh"));
    expect(en).toContain("RDK X3 Module's 5V (pin 2) gets power from");
    expect(zh).toContain("RDK X3 Module 的 5V（2 脚）由");
    expect(zh).not.toContain("(pin");
  });
});

describe("sorting keeps to the printed label", () => {
  /** An Uno with D2 wired to the Pico's GP1 and GP10: "GP1 (" sorts before "GP10", "GP1（" would not. */
  function design(): { d: Design; uno: string; pico: string } {
    const b = builder();
    const uno = b.add("arduino-uno-r3");
    const pico = b.add("pi-pico-2");
    b.wire([uno, "d2"], [pico, "pin14"]); // GP10
    b.wire([uno, "d2"], [pico, "pin2"]); // GP1
    return { d: b.design, uno, pico };
  }

  it("the pin table lists the wires in the same order in both languages", () => {
    const { d } = design();
    const en = pinTable(d);
    const zh = pinTable(d, "zh");
    expect(zh.map((r) => r.wireId)).toEqual(en.map((r) => r.wireId));
    const picoName = d.parts[1].name;
    expect(en.map((r) => r.to)).toEqual([`${picoName} · GP1 (pin 2)`, `${picoName} · GP10 (pin 14)`]);
    expect(zh.map((r) => r.to)).toEqual(en.map((r) => r.to.replace(/ \(pin (\d+)\)$/, "（$1 脚）")));
  });

  it("a warning's free-pin suggestions come in the same order in both languages", () => {
    const { d, pico } = design();
    const nets = buildNets(d);
    const ctx = (lang: Lang) => ({ design: d, nets, power: analyzePower(d, nets), lang });
    const en = freeBoardPins(ctx("en"), pico, [], 40).labels;
    const zh = freeBoardPins(ctx("zh"), pico, [], 40).labels;
    expect(en.length).toBeGreaterThan(5);
    expect(zh).toEqual(en.map((l) => pinLabelText("zh", l)));
  });

  it("the pin table's free-pins list follows pin order in both languages", () => {
    const { d } = design();
    const en = freePins(d);
    const zh = freePins(d, "zh");
    expect(zh).toEqual(en.map((f) => ({ ...f, pins: f.pins.map((l) => pinLabelText("zh", l)) })));
  });
});

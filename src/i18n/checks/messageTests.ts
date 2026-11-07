// Test helper for the Chinese warnings, shared by the rule test files: the
// direct test of every Chinese message in a module, and the end-to-end check
// of a rule fixture in both languages.

import { describe, expect, it } from "vitest";
import { runChecks } from "../../checks/index";
import type { RuleId, Warning } from "../../checks/types";
import type { Design } from "../../design/types";
import { getPart, setTestParts } from "../../parts/catalog";
import { defaultSettings, resolvePins } from "../../parts/types";
import type { Lang } from "../lang";
import { pinLabelText } from "../partText";
import { PART_TEXT_NAMES, strayEnglish } from "../testing";
import type { RuleFixture } from "./fixtures";
import { ma, volts } from "./shared";

/** Sample arguments, or arguments with the values the copy leaves out on purpose (a count stands for them). */
export type Sample<A extends unknown[]> =
  | A
  /** `same`: the Chinese is the English on purpose (only figures, or a single name). */
  | { args: A; absent?: (string | number)[]; same?: true };
/** For each message: samples for a function, "text" for a plain string. */
export type Cases<M> = {
  [K in keyof M]: M[K] extends (...args: infer A) => string ? Sample<A>[] : "text";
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

/**
 * Every Chinese message of a module, called with its samples: it says
 * something, differs from the English, leaves no English words and keeps
 * every name, label and figure it was given.
 */
export function checkModule<M extends object>(name: string, en: M, zh: M, cases: Cases<M>, extra: string[] = []) {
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
          expect(strayEnglish(out, [...PART_TEXT_NAMES, ...extra]), label).toEqual([]);
          for (const v of valuesOf(args))
            if (!absent.includes(v)) expect(shows(out, v), `${label} keeps ${v}`).toBe(true);
        }
      });
    }
  });
}

export const shape = (w: Warning) => ({
  id: w.id,
  rule: w.rule,
  severity: w.severity,
  parts: w.parts,
  wires: w.wires,
  estimate: w.estimate,
});

/** Placed parts' names, and their pins' labels as the design has them set (shown in `lang`). */
export function namesIn(d: Design, lang: Lang = "en"): { parts: string[]; labels: string[] } {
  const labels = new Set<string>();
  for (const p of d.parts) {
    const def = getPart(p.type);
    if (!def) continue;
    for (const pin of resolvePins(def, { ...defaultSettings(def), ...p.settings }))
      labels.add(pinLabelText(lang, pin.label));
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

/** The facts in an English field that its Chinese must keep: a pin label as Chinese shows it. */
export function facts(text: string, d: Design): string[] {
  const { parts, labels } = namesIn(d);
  const out = new Set<string>(text.match(/\d+(?:[.,]\d+)*/g) ?? []);
  for (const n of parts) if (text.includes(n)) out.add(n);
  for (const l of labels) if (labelLike(l) && standsIn(text, l)) out.add(pinLabelText("zh", l));
  return [...out];
}

/**
 * One rule fixture in both languages: the English still reaches the
 * fixture's branch, the same warnings fire, and each warning of `rules` has
 * Chinese what, why and fix that differ from the English, leave no English
 * words, keep the English field's facts and keep its hedges.
 */
export function checkFixture(f: RuleFixture, rules: RuleId[]) {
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
  // Test parts have no Chinese text: their names, port labels and settings
  // stay as the test wrote them.
  const testNames = (f.testParts ?? []).flatMap((p) => [
    p.name,
    ...(p.ports ?? []).map((q) => q.label),
    ...(p.settings ?? []).flatMap((x) => [x.label, ...(x.type === "choice" ? x.options.map((o) => o.label) : [])]),
  ]);
  const extra = [...PART_TEXT_NAMES, ...namesIn(d).parts, ...namesIn(d, "zh").labels, ...testNames];
  en.forEach((e, i) => {
    if (!rules.includes(e.rule)) return;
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
}

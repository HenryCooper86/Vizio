// The words every warning rule shares, per language: the fallback name for a
// part that can't be found, a part's pin ("X's D5" / "X 的 D5"), lists, "a"
// and "the", "about" for an estimate, and voltage ranges. The English helpers
// are moved here verbatim from src/checks/rules/shared.ts, which re-exports
// them. Chinese has its own list joiner (、 and 和) and possessive (的), and
// never goes through the English ones. Figures are formatted the same in
// both languages (5 V, 2,500 mA).

import type { Lang } from "../lang";

/** A figure as the copy needs it: its value and whether it is an estimate. */
export type Amount = { value: number; estimate?: boolean };

/** 5 → "5", 3.3 → "3.3". */
export function volts(v: number): string {
  return `${Math.round(v * 10) / 10}`;
}

/** 2500 → "2,500". */
export function ma(n: number): string {
  return Math.round(n).toLocaleString("en-US");
}

// English helpers, moved verbatim.

/**
 * "RDK S100 Camera Expansion Board's GMSL 1": a part's name and a label, for
 * a catalog part that isn't placed.
 */
export function catalogLabel(name: string, label: string) {
  return `${name}${name.endsWith("s") ? "'" : "'s"} ${label}`;
}

/**
 * "a Bus Servo Adapter (A)", "an STS3215 bus servo", "an RDK X5": "an" before
 * a vowel sound, including a letter said as its name (S, R, X…). A "U" said
 * "you" takes "a": a capital after it (USB), or "Uni…"/"Use…" (B66).
 */
export const article = (name: string) =>
  /^(U[A-Z]|Uni|Use)/.test(name) || !/^([AEIOU]|[FHLMNRSX][A-Z0-9])/.test(name)
    ? `a ${name}`
    : `an ${name}`;

/** "a", "a and b", "a, b and c" (or "or"). */
export function joinList(items: string[], word: "and" | "or" = "and"): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} ${word} ${items[items.length - 1]}`;
}

/** "about " when the figure is an estimate. */
export const about = (estimate: boolean) => (estimate ? "about " : "");

/** "7–12 V", "at least 7 V", "at most 5.5 V", with "about" for estimates. */
export function range(min?: Amount, max?: Amount): string {
  const est = Boolean(min?.estimate || max?.estimate);
  if (min && max)
    return `${about(est)}${volts(min.value)}–${volts(max.value)} V`;
  if (min) return `at least ${about(est)}${volts(min.value)} V`;
  if (max) return `at most ${about(est)}${volts(max.value)} V`;
  return "any voltage";
}

// Chinese helpers.

// Chinese characters, and the punctuation and spaces that never take a gap.
const IDEO = /[⺀-⿿぀-ヿ㐀-䶿一-鿿豈-﫿]/;
const QUIET = /[\s -⁯　-〿＀-￯]/;
const latin = (c: string) => c !== "" && !IDEO.test(c) && !QUIET.test(c);
const gap = (a: string, b: string) =>
  (IDEO.test(a) && latin(b)) || (latin(a) && IDEO.test(b)) ? " " : "";

/**
 * A Chinese sentence with its values put in: a space goes between a value
 * and the Chinese next to it when one side is a Latin name, a number or a
 * unit ("Arduino Uno R3 的 D5", "3 个元件"), and none next to Chinese or
 * full-width punctuation ("左电机的 D5", "（L298N）"). The values themselves
 * are never changed.
 */
export function cn(parts: TemplateStringsArray, ...values: (string | number)[]): string {
  let out = parts[0];
  values.forEach((v, i) => {
    const s = String(v);
    const next = parts[i + 1];
    if (s) out += gap(out.slice(-1), s[0]) + s;
    if (next) out += gap(out.slice(-1), next[0]) + next;
  });
  return out;
}

/** "A", "A 和 B", "A、B 和 C" (或 for "or"), spaced as `cn` spaces. */
function listCn(items: string[], word: "and" | "or" = "and"): string {
  if (items.length <= 1) return items.join("");
  const last = items[items.length - 1];
  return cn`${items.slice(0, -1).join("、")}${word === "and" ? "和" : "或"}${last}`;
}

export interface SharedMessages {
  /** The name of a placed part that can't be found. */
  aPart: string;
  /** A part's pin or socket: "Arduino Uno R3's D5". */
  possessive(owner: string, label: string): string;
  /** "a, b and c" (or "or"). */
  list(items: string[], word?: "and" | "or"): string;
  /** A part spoken of as one of its kind: "an RDK X5". */
  a(name: string): string;
  /** A catalog part spoken of as the one: "the 2S LiPo battery". */
  the(name: string): string;
  /** "about " when the figure is an estimate. */
  about(estimate: boolean): string;
  /** "7–12 V", "at least 7 V", "at most 5.5 V", "any voltage". */
  range(min?: Amount, max?: Amount): string;
  /** "5 V", "about 4.5 V". */
  v(f: Amount): string;
  /** "500 mA", "about 2,500 mA". */
  mA(f: Amount): string;
}

const en: SharedMessages = {
  aPart: "A part",
  possessive: catalogLabel,
  list: joinList,
  a: article,
  the: (name) => `the ${name}`,
  about,
  range,
  v: (f) => `${about(Boolean(f.estimate))}${volts(f.value)} V`,
  mA: (f) => `${about(Boolean(f.estimate))}${ma(f.value)} mA`,
};

const zhAbout = (estimate: boolean) => (estimate ? "约 " : "");

const zh: SharedMessages = {
  aPart: "某个元件",
  possessive: (owner, label) => cn`${owner}的${label}`,
  list: listCn,
  a: (name) => name,
  the: (name) => name,
  about: zhAbout,
  range(min, max) {
    const est = Boolean(min?.estimate || max?.estimate);
    if (min && max) return `${zhAbout(est)}${volts(min.value)}–${volts(max.value)} V`;
    if (min) return cn`至少${zhAbout(est)}${volts(min.value)} V`;
    if (max) return cn`最多${zhAbout(est)}${volts(max.value)} V`;
    return "任意电压";
  },
  v: (f) => `${zhAbout(Boolean(f.estimate))}${volts(f.value)} V`,
  mA: (f) => `${zhAbout(Boolean(f.estimate))}${ma(f.value)} mA`,
};

export const sharedMessages: Record<Lang, SharedMessages> = { en, zh };

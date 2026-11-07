// Which language the interface speaks. Remembered per browser; with nothing
// remembered, any Chinese browser language starts in Chinese. Storage can be
// unavailable, so it only ever helps.

export type Lang = "en" | "zh";

export const LANG_KEY = "vizio-maker-v1:lang";

/** The value for <html lang>. */
export const HTML_LANG: Record<Lang, string> = { en: "en", zh: "zh-CN" };

export const DOC_TITLE: Record<Lang, string> = {
  en: "Vizio — Plan your robot's wiring",
  zh: "Vizio — 规划机器人接线",
};

/** Stored choice, else the browser's language (any zh-* is Simplified Chinese), else English. */
export function initialLang(): Lang {
  try {
    const v = localStorage.getItem(LANG_KEY);
    if (v === "en" || v === "zh") return v;
  } catch {
    /* storage unavailable: use the browser language */
  }
  try {
    if (typeof navigator !== "undefined" && /^zh/i.test(navigator.language)) return "zh";
  } catch {
    /* no language: English */
  }
  return "en";
}

export function storeLang(l: Lang): void {
  try {
    localStorage.setItem(LANG_KEY, l);
  } catch {
    /* the choice still applies for this visit */
  }
}

/** The entry for a language; also for code that is not a component. */
export function pick<T>(m: Record<Lang, T>, lang: Lang): T {
  return m[lang];
}

// Chinese characters, and the punctuation and spaces that never take a gap.
const IDEO = /[⺀-⿿぀-ヿ㐀-䶿一-鿿豈-﫿]/;
const QUIET = /[\s\u2000-\u206f\u3000-\u303f\uff00-\uffef]/;
const latin = (c: string) => c !== "" && !IDEO.test(c) && !QUIET.test(c);

/**
 * The space Chinese text takes between two characters: one where a Chinese
 * character meets a Latin letter, digit or unit ("Arduino Uno R3 的",
 * "3 个"), none next to Chinese or full-width punctuation.
 */
export function zhGap(before: string, after: string): string {
  return (IDEO.test(before) && latin(after)) || (latin(before) && IDEO.test(after)) ? " " : "";
}

/**
 * Chinese list: "A", "A 和 B", "A、B 和 C", or with 或. 和 takes a space only
 * on a side whose item starts or ends with a Latin letter or digit:
 * "D5、D6 和 D7", "电池和电机", "Arduino Uno R3 和电池".
 */
export function listZh(items: string[], word: "和" | "或" = "和"): string {
  if (items.length <= 1) return items[0] ?? "";
  const head = items.slice(0, -1).join("、");
  const last = items[items.length - 1];
  return `${head}${zhGap(head.slice(-1), word)}${word}${zhGap(word, last[0] ?? "")}${last}`;
}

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

/** Chinese list: "A", "A和B", "A、B和C". */
export function listZh(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join("、")}和${items[items.length - 1]}`;
}

// Which theme the interface wears. Remembered per browser; with nothing
// remembered it follows the system. Storage can be unavailable, so it only
// ever helps. The inline script in index.html reads the same key before the
// first paint.

export type ThemeChoice = "light" | "dark" | "system";
export type Theme = "light" | "dark";

export const THEME_KEY = "vizio-maker-v1:theme";
export const DARK_QUERY = "(prefers-color-scheme: dark)";

/** The top bar colour per theme (the browser's address bar follows it). */
export const THEME_COLOR: Record<Theme, string> = { light: "#ffffff", dark: "#1b2229" };

export function initialThemeChoice(): ThemeChoice {
  try {
    const v = localStorage.getItem(THEME_KEY);
    if (v === "light" || v === "dark" || v === "system") return v;
  } catch {
    /* storage unavailable: follow the system */
  }
  return "system";
}

export function storeThemeChoice(c: ThemeChoice): void {
  try {
    localStorage.setItem(THEME_KEY, c);
  } catch {
    /* the choice still applies for this visit */
  }
}

export function resolveTheme(c: ThemeChoice, prefersDark: boolean): Theme {
  return c === "system" ? (prefersDark ? "dark" : "light") : c;
}

/** True when the system asks for dark; false where matchMedia is missing. */
export function systemPrefersDark(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia(DARK_QUERY).matches
    : false;
}

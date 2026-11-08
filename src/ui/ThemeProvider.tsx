// Holds the theme for the whole app. Components read it with useTheme();
// without a provider (a component rendered alone in a test) it is light.
// The page itself follows through <html data-theme>, set only for a forced
// Light or Dark (the stylesheet handles Match system with no script).

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import {
  DARK_QUERY,
  THEME_COLOR,
  initialThemeChoice,
  resolveTheme,
  storeThemeChoice,
  systemPrefersDark,
  type Theme,
  type ThemeChoice,
} from "./theme";

type Value = { choice: ThemeChoice; theme: Theme; setChoice(c: ThemeChoice): void };

const NONE: Value = { choice: "system", theme: "light", setChoice: () => {} };
const Ctx = createContext<Value>(NONE);

export function ThemeProvider(p: { initial?: ThemeChoice; children: React.ReactNode }) {
  const [choice, set] = useState<ThemeChoice>(() => p.initial ?? initialThemeChoice());
  const [prefersDark, setPrefersDark] = useState(systemPrefersDark);
  const setChoice = useCallback((c: ThemeChoice) => {
    set(c);
    storeThemeChoice(c);
  }, []);

  // Listen to the system only while it decides.
  useEffect(() => {
    if (choice !== "system") return;
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      setPrefersDark(false);
      return;
    }
    const mq = window.matchMedia(DARK_QUERY);
    const onChange = () => setPrefersDark(mq.matches);
    onChange();
    if (typeof mq.addEventListener !== "function") return;
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [choice]);

  const theme = resolveTheme(choice, prefersDark);

  // <html data-theme> only for a forced choice; the address-bar colour follows.
  useEffect(() => {
    const root = document.documentElement;
    if (choice === "system") delete root.dataset.theme;
    else root.dataset.theme = choice;
    document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((m) => {
      if (m.dataset.media === undefined) m.dataset.media = m.getAttribute("media") ?? "";
      if (m.dataset.content === undefined) m.dataset.content = m.getAttribute("content") ?? "";
      if (choice === "system") {
        if (m.dataset.media) m.setAttribute("media", m.dataset.media);
        m.setAttribute("content", m.dataset.content);
      } else {
        m.removeAttribute("media");
        m.setAttribute("content", THEME_COLOR[choice]);
      }
    });
  }, [choice]);

  const value = useMemo(() => ({ choice, theme, setChoice }), [choice, theme, setChoice]);
  return <Ctx.Provider value={value}>{p.children}</Ctx.Provider>;
}

export function useTheme(): Value {
  return useContext(Ctx);
}

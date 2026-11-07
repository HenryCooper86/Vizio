// Holds the language for the whole app. Components read it with useLang(),
// and their messages with useUi(); without a provider (a component rendered
// alone in a test) it is English. The messages themselves (ui.ts) are plain
// data, so the exports can read them without React.

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { DOC_TITLE, HTML_LANG, initialLang, storeLang, type Lang } from "./lang";
import { UI, type UiMessages } from "./ui";

type Value = { lang: Lang; setLang(l: Lang): void };

const NONE: Value = { lang: "en", setLang: () => {} };
const Ctx = createContext<Value>(NONE);

export function LangProvider(p: { initial?: Lang; children: React.ReactNode }) {
  const [lang, set] = useState<Lang>(() => p.initial ?? initialLang());
  const setLang = useCallback((l: Lang) => {
    set(l);
    storeLang(l);
  }, []);
  // The page's own language and title follow the choice.
  useEffect(() => {
    document.documentElement.lang = HTML_LANG[lang];
    document.title = DOC_TITLE[lang];
  }, [lang]);
  const value = useMemo(() => ({ lang, setLang }), [lang, setLang]);
  return <Ctx.Provider value={value}>{p.children}</Ctx.Provider>;
}

export function useLang(): Value {
  return useContext(Ctx);
}

/** The shell messages for the current language. */
export function useUi(): UiMessages {
  return UI[useLang().lang];
}

/** The entry for a language (kept in lang.ts, so code outside React needn't import React). */
export { pick } from "./lang";

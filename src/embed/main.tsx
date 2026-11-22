// The embed view's entry (embed.html). The page that frames it may choose the
// look and the language in the address: ?theme=light|dark and ?lang=en|zh.
// Without them it follows the reader's system, like the rest of the site.

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../styles.css";
import "./embed.css";
import { EMBED } from "../i18n/embed";
import { LangProvider } from "../i18n/LangProvider";
import { ThemeProvider } from "../ui/ThemeProvider";
import { Embed } from "./Embed";

const query = new URLSearchParams(window.location.search);
const theme = query.get("theme");
const lang = query.get("lang");

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider initial={theme === "light" || theme === "dark" ? theme : undefined}>
      <LangProvider initial={lang === "en" || lang === "zh" ? lang : undefined} title={{ en: EMBED.en.docTitle, zh: EMBED.zh.docTitle }}>
        <Embed />
      </LangProvider>
    </ThemeProvider>
  </StrictMode>,
);

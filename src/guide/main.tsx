// The user guide's entry (guide.html). It shares the app's stylesheet, theme
// and language, so a choice made in either place holds in both.

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../styles.css";
import "./page.css";
import "./guide.css";
import { GUIDE } from "../i18n/guide";
import { LangProvider } from "../i18n/LangProvider";
import { ThemeProvider } from "../ui/ThemeProvider";
import { Guide } from "./Guide";

const TITLE = { en: GUIDE.en.docTitle, zh: GUIDE.zh.docTitle };

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider>
      <LangProvider title={TITLE}>
        <Guide />
      </LangProvider>
    </ThemeProvider>
  </StrictMode>,
);

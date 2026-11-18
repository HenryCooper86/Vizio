// The overview's entry (welcome.html). Like the guide's, it shares the app's
// stylesheet, theme and language, so a choice made on any page holds on all.

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../styles.css";
import "../guide/page.css";
import "./welcome.css";
import { LangProvider } from "../i18n/LangProvider";
import { WELCOME } from "../i18n/welcome";
import { ThemeProvider } from "../ui/ThemeProvider";
import { Welcome } from "./Welcome";

const TITLE = { en: WELCOME.en.docTitle, zh: WELCOME.zh.docTitle };

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider>
      <LangProvider title={TITLE}>
        <Welcome />
      </LangProvider>
    </ThemeProvider>
  </StrictMode>,
);

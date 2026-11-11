// The parts reference's entry (parts.html). Like the guide's, it shares the
// app's stylesheet, theme and language, so a choice made in any of the three
// holds in all of them.

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../styles.css";
import "./page.css";
import "./partsRef.css";
import { PARTS_REF } from "../i18n/partsRef";
import { LangProvider } from "../i18n/LangProvider";
import { ThemeProvider } from "../ui/ThemeProvider";
import { PartsRef } from "./PartsRef";

const TITLE = { en: PARTS_REF.en.docTitle, zh: PARTS_REF.zh.docTitle };

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider>
      <LangProvider title={TITLE}>
        <PartsRef />
      </LangProvider>
    </ThemeProvider>
  </StrictMode>,
);

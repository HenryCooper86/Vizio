import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles.css";
import { LangProvider } from "./i18n/LangProvider";
import { ThemeProvider } from "./ui/ThemeProvider";
import { installPointerTracker } from "./ui/inputMode";

installPointerTracker();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider>
      <LangProvider>
        <App />
      </LangProvider>
    </ThemeProvider>
  </StrictMode>,
);

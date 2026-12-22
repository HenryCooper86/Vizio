import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles.css";
import { LangProvider } from "./i18n/LangProvider";
import { Boundary } from "./ui/Loaded";
import { ThemeProvider } from "./ui/ThemeProvider";
import { installPointerTracker } from "./ui/inputMode";
import { registerOffline } from "./offline/register";

installPointerTracker();
registerOffline();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider>
      <LangProvider>
        <Boundary kind="page">
          <App />
        </Boundary>
      </LangProvider>
    </ThemeProvider>
  </StrictMode>,
);

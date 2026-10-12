import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { browserModelRepository } from "./assets/modelStore";
import { initializeModels } from "./storage/bootstrap";
import "./styles.css";
import "./components/studio-chrome.css";
async function start() {
  await initializeModels(browserModelRepository());
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
void start();

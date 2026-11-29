import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { startDraftSync } from "./drafts";
import { importSharedFromLocation } from "./files";
import "./i18n";
import "./index.css";

const root = document.getElementById("root");
if (!root) throw new Error("#root element not found");

// Share links (#share=...) open after drafts load, so an imported chart is not overwritten.
void startDraftSync().then(importSharedFromLocation);
window.addEventListener("hashchange", () => void importSharedFromLocation());

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

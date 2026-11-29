import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { startDraftSync } from "./drafts";
import "./i18n";
import "./index.css";

const root = document.getElementById("root");
if (!root) throw new Error("#root element not found");

void startDraftSync();

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

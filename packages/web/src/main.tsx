import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { startCloud } from "./cloud/cloudStore";
import { startDraftSync } from "./drafts";
import { importSharedFromLocation } from "./files";
import { liveToken, startLiveView } from "./live";
import { importSharedPlanFromLocation } from "./planFiles";
import { startSyncTracking } from "./sync/syncStore";
import { maybeStartTour } from "./tour";
import { activeTeam } from "./workspace";
import "./i18n";
import "./index.css";

const root = document.getElementById("root");
if (!root) throw new Error("#root element not found");

// Share links (#share=...) open after drafts load, so an imported chart is not overwritten.
const importShared = async () => {
  await importSharedFromLocation();
  await importSharedPlanFromLocation();
};
if (liveToken) {
  // A live share link: show the shared document only; keep nothing in this browser.
  void startLiveView();
} else {
  void startDraftSync()
    .then(importShared)
    .then(() => {
      maybeStartTour();
      // The gist holds the user's own documents; a team's workspace syncs only with the team.
      if (!activeTeam) startSyncTracking();
      return startCloud();
    });
  window.addEventListener("hashchange", () => void importShared());
}

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

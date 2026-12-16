import { parsePlanYaml } from "@gamedev-org-kit/core";
import { create } from "zustand";
import exampleYaml from "../../schema/examples/plan.solo-tycoon.yaml?raw";
import { uniqueDocId, useDocs } from "./docStore";
import { usePlans } from "./planStore";
import { useProcessDocs } from "./processDocStore";
import { type Tab, useView } from "./store";

/**
 * A short tour for a first visit: what each tab is for, in the order people use them, and an
 * example plan to look at. Shown once (remembered in this browser); the header's "?" opens it again.
 */

const SEEN = "gamedev-org-kit:welcomed";

/** Each step and the tab it shows behind the card. */
export const TOUR_STEPS: { id: string; tab?: Tab }[] = [
  { id: "welcome" },
  { id: "org", tab: "org" },
  { id: "process", tab: "process" },
  { id: "plan", tab: "plan" },
  { id: "save" },
];

interface TourState {
  open: boolean;
  step: number;
}

export const useTour = create<TourState>()(() => ({ open: false, step: 0 }));

const remember = () => {
  try {
    localStorage.setItem(SEEN, "1");
  } catch {
    // Without storage the tour shows again next time; harmless.
  }
};

export function goToStep(step: number): void {
  const target = Math.max(0, Math.min(TOUR_STEPS.length - 1, step));
  const tab = TOUR_STEPS[target]?.tab;
  if (tab) useView.getState().setTab(tab);
  useTour.setState({ open: true, step: target });
}

export function openTour(): void {
  goToStep(0);
}

export function closeTour(): void {
  remember();
  useTour.setState({ open: false });
}

/**
 * Opens the tour on a first visit: nothing seen before, nothing saved yet, and not arriving
 * through a link (an invite, a shared chart or plan, a sign-in), which has its own purpose.
 */
export function maybeStartTour(): void {
  try {
    if (localStorage.getItem(SEEN)) return;
  } catch {
    return;
  }
  const url = new URL(window.location.href);
  if (url.search || url.hash) return;
  const empty =
    !Object.keys(useDocs.getState().docs).length &&
    !Object.keys(useProcessDocs.getState().docs).length &&
    !Object.keys(usePlans.getState().docs).length;
  if (empty) openTour();
  else remember();
}

/** Opens the example plan (a solo tycoon game, 18 months) as the user's own copy. */
export function openExamplePlan(): void {
  const parsed = parsePlanYaml(exampleYaml);
  if (!parsed.ok) return;
  const { docs, put } = usePlans.getState();
  const id = uniqueDocId(parsed.plan.id, Object.keys(docs));
  put({ ...parsed.plan, id });
  useView.getState().setTab("plan");
  closeTour();
}

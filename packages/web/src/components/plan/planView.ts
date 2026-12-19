import { create } from "zustand";

/** Which result the plan tab shows; an alert's "show" button switches it to progress. */
export const useResultView = create<{ view: "plan" | "progress" | "whatIf" }>()(() => ({
  view: "plan",
}));

/** Today as "YYYY-MM-DD" in the user's own time zone. */
export const localToday = () => {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

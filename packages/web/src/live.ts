import { type SyncKind, syncKey } from "@gamedev-org-kit/core";
import { create } from "zustand";
import { cloudClient } from "./cloud/client";
import { cloudConfigured } from "./cloud/config";
import { type Doc, putAsEdit, validDoc } from "./sync/engine";

/**
 * A live share link (?live=<token>): the page shows one team document read-only, as the team last
 * saved it, to anyone, without signing in. Nothing is kept in this browser: no drafts, no sync.
 * The document is fetched again every minute and when the window comes back into focus.
 */

const REFRESH = 60_000;

export const liveToken: string | undefined = (() => {
  try {
    return new URL(window.location.href).searchParams.get("live") ?? undefined;
  } catch {
    return undefined;
  }
})();

interface LiveState {
  status: "loading" | "ok" | "gone" | "error";
  kind: SyncKind | undefined;
  id: string | undefined;
  updatedAt: string | undefined;
  checkedAt: number | undefined;
}

export const useLive = create<LiveState>()(() => ({
  status: "loading",
  kind: undefined,
  id: undefined,
  updatedAt: undefined,
  checkedAt: undefined,
}));

interface Shared {
  kind: SyncKind;
  updatedAt: string;
  doc: Doc;
  org?: Doc;
  process?: Doc;
}

async function load(token: string, first: boolean): Promise<void> {
  try {
    const client = await cloudClient();
    const { data, error } = await client.rpc("shared_document", { share_token: token });
    if (error) throw error;
    const shared = data as Shared | null;
    if (!shared || !validDoc(shared.kind, shared.doc)) {
      useLive.setState({ status: "gone", checkedAt: Date.now() });
      return;
    }
    const { kind, updatedAt } = shared;
    const unchanged = useLive.getState().updatedAt === updatedAt;
    if (!unchanged) {
      // A plan brings the team's own chart and process it uses.
      if (shared.org && validDoc("org", shared.org))
        putAsEdit("org", shared.org, { replace: true });
      if (shared.process && validDoc("process", shared.process))
        putAsEdit("process", shared.process, { replace: true });
      putAsEdit(kind, shared.doc, { replace: true });
      if (first) {
        const { openDocument } = await import("./cloud/cloudStore");
        openDocument(kind, shared.doc.id);
      }
    }
    useLive.setState({
      status: "ok",
      kind,
      id: shared.doc.id,
      updatedAt,
      checkedAt: Date.now(),
    });
  } catch {
    useLive.setState({
      status: useLive.getState().updatedAt ? "ok" : "error",
      checkedAt: Date.now(),
    });
  }
}

/** Shows the shared document and keeps it current. */
export async function startLiveView(): Promise<void> {
  const token = liveToken;
  if (!token) return;
  if (!cloudConfigured) {
    useLive.setState({ status: "error" });
    return;
  }
  await load(token, true);
  setInterval(() => void load(token, false), REFRESH);
  window.addEventListener("focus", () => void load(token, false));
}

/** The document the link shows, as a sync key (for tests and the banner). */
export const liveKey = () => {
  const { kind, id } = useLive.getState();
  return kind && id ? syncKey(kind, id) : undefined;
};

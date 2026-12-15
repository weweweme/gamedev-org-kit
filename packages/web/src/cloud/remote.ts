import {
  contentHash,
  type SyncKey,
  type SyncKind,
  type SyncState,
  splitSyncKey,
  syncKey,
} from "@gamedev-org-kit/core";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Doc, Remote } from "../sync/engine";

/** Why a call to the account server failed, in the terms the UI shows. */
export type CloudErrorKind = "conflict" | "unreachable" | "forbidden" | "other";

export class CloudError extends Error {
  constructor(
    readonly kind: CloudErrorKind,
    message: string,
  ) {
    super(message);
  }
}

interface ApiError {
  message: string;
  code?: string;
}

export function cloudError(error: ApiError, status?: number): CloudError {
  if (error.message === "conflict") return new CloudError("conflict", error.message);
  if (error.code === "42501" || error.message === "forbidden" || status === 401 || status === 403)
    return new CloudError("forbidden", error.message);
  // A paused project, a network that is down, or a server error all look the same from here.
  if (!status || status >= 500 || /fetch|network/i.test(error.message))
    return new CloudError("unreachable", error.message);
  return new CloudError("other", error.message);
}

interface Row {
  kind: SyncKind;
  slug: string;
  content: unknown;
  version: number;
  deleted: boolean;
  updated_at: string;
}

/** The documents of one team on the account server, as a sync remote. */
export function teamRemote(client: SupabaseClient, team: string): Remote {
  /** Each document's version as last read; saves are accepted only against this version. */
  const versions = new Map<SyncKey, number>();
  return {
    async read() {
      const { data, error, status } = await client
        .from("documents")
        .select("kind, slug, content, version, deleted, updated_at")
        .eq("team_id", team);
      if (error) throw cloudError(error, status);
      const state: SyncState = {};
      const docs = new Map<SyncKey, unknown>();
      versions.clear();
      for (const row of (data ?? []) as Row[]) {
        const key = syncKey(row.kind, row.slug);
        versions.set(key, row.version);
        state[key] = {
          hash: row.deleted ? undefined : contentHash(row.content),
          updatedAt: Date.parse(row.updated_at) || 0,
        };
        if (!row.deleted) docs.set(key, row.content);
      }
      return { state, docs };
    },
    async write(puts: Map<SyncKey, Doc>, deletes: SyncKey[]) {
      for (const [key, doc] of puts) {
        const { kind, id } = splitSyncKey(key);
        const { data, error, status } = await client.rpc("save_document", {
          team,
          doc_kind: kind,
          doc_slug: id,
          doc_content: doc,
          expected_version: versions.get(key) ?? null,
        });
        if (error) throw cloudError(error, status);
        versions.set(key, data as number);
      }
      for (const key of deletes) {
        const { kind, id } = splitSyncKey(key);
        const { data, error, status } = await client.rpc("delete_document", {
          team,
          doc_kind: kind,
          doc_slug: id,
          expected_version: versions.get(key) ?? null,
        });
        if (error) throw cloudError(error, status);
        versions.set(key, data as number);
      }
    },
  };
}

import { computePlan, type PlanDigest, planDigest, rolesForOrg } from "@gamedev-org-kit/core";
import type { SupabaseClient } from "@supabase/supabase-js";
import { orgs, processes, rolesById } from "../data";
import { useDocs } from "../docStore";
import { usePlans } from "../planStore";
import { useProcessDocs } from "../processDocStore";
import { cloudError } from "./remote";

/**
 * The server writes Slack and Discord messages from each tracked plan's digest (core planDigest),
 * because it does not run the planner. After every sync to a team this brings the team's digests
 * in line with this browser's tracked plans: changed ones uploaded, gone or untracked ones removed.
 */
export function localDigests(): Map<string, PlanDigest> {
  const out = new Map<string, PlanDigest>();
  const orgDocs = useDocs.getState().docs;
  const processDocs = useProcessDocs.getState().docs;
  for (const plan of Object.values(usePlans.getState().docs)) {
    if (!plan.progress) continue;
    const org = orgDocs[plan.org] ?? orgs.find((o) => o.id === plan.org);
    const process = processDocs[plan.process] ?? processes.find((p) => p.id === plan.process);
    if (!org || !process) continue;
    try {
      const result = computePlan(plan, org, process, rolesForOrg(org, rolesById));
      out.set(plan.id, planDigest(plan, result, process));
    } catch {
      // A plan the planner cannot work out has no digest; the app shows why.
    }
  }
  return out;
}

// What was last brought in line, so a sync that changed no tracked plan asks the server nothing.
let settled: string | undefined;

export async function syncDigests(client: SupabaseClient, team: string): Promise<void> {
  const local = localDigests();
  const stamp = JSON.stringify([team, [...local]]);
  if (stamp === settled) return;
  const { data, error, status } = await client
    .from("plan_digests")
    .select("slug, digest")
    .eq("team_id", team);
  if (error) throw cloudError(error, status);
  const remote = new Map(
    ((data ?? []) as { slug: string; digest: unknown }[]).map((row) => [row.slug, row.digest]),
  );
  const changed = [...local].filter(
    ([slug, digest]) => JSON.stringify(remote.get(slug)) !== JSON.stringify(digest),
  );
  if (changed.length) {
    const rows = changed.map(([slug, digest]) => ({
      team_id: team,
      slug,
      digest,
      updated_at: new Date().toISOString(),
    }));
    const up = await client.from("plan_digests").upsert(rows);
    if (up.error) throw cloudError(up.error, up.status);
  }
  const gone = [...remote.keys()].filter((slug) => !local.has(slug));
  if (gone.length) {
    const del = await client.from("plan_digests").delete().eq("team_id", team).in("slug", gone);
    if (del.error) throw cloudError(del.error, del.status);
  }
  settled = stamp;
}

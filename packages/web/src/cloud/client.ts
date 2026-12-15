import type { SupabaseClient } from "@supabase/supabase-js";
import { cloudKey, cloudUrl } from "./config";

let client: Promise<SupabaseClient> | undefined;

/** The Supabase client, loaded only when accounts are in use (it is a large library). */
export function cloudClient(): Promise<SupabaseClient> {
  client ??= import("@supabase/supabase-js").then(({ createClient }) =>
    createClient(cloudUrl, cloudKey, {
      auth: { flowType: "pkce", detectSessionInUrl: true, persistSession: true },
    }),
  );
  return client;
}

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

/**
 * A throwaway Postgres (PGlite) with just enough of Supabase to run the migrations: the auth
 * schema with auth.uid(), and the authenticated role that row level security applies to.
 */
export async function freshDb() {
  const db = new PGlite();
  await db.exec(`
    create role authenticated nologin;
    create role anon nologin;
    create schema auth;
    create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    grant usage on schema auth to authenticated, anon;
    grant execute on function auth.uid() to authenticated, anon;
    grant usage on schema public to authenticated, anon;
  `);
  const dir = join(import.meta.dirname, "..", "supabase", "migrations");
  for (const file of readdirSync(dir).sort()) await db.exec(readFileSync(join(dir, file), "utf8"));

  /** Signs a user up (the personal-team trigger runs) and returns their id. */
  const signUp = async (email: string, meta: Record<string, string> = {}) => {
    const id = crypto.randomUUID();
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [
      id,
      email,
      meta,
    ]);
    return id;
  };

  /** Runs queries as a signed-in user, under row level security. */
  const as = async <T>(user: string, run: () => Promise<T>): Promise<T> => {
    await db.exec(
      `set role authenticated; select set_config('request.jwt.claim.sub', '${user}', false);`,
    );
    try {
      return await run();
    } finally {
      await db.exec("reset role; select set_config('request.jwt.claim.sub', '', false);");
    }
  };

  const rows = async <T>(sql: string, params: unknown[] = []) =>
    (await db.query<T>(sql, params)).rows;
  const one = async <T>(sql: string, params: unknown[] = []) => (await rows<T>(sql, params))[0];
  return { db, signUp, as, rows, one };
}

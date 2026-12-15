/**
 * Which workspace this browser shows: the user's own (undefined) or a team's. Each workspace keeps
 * its documents in a separate IndexedDB database, so switching never mixes a team's documents with
 * one's own. Switching reloads the app.
 */

const KEY = "gamedev-org-kit:workspace";

function read(): string | undefined {
  try {
    return localStorage.getItem(KEY) ?? undefined;
  } catch {
    return undefined;
  }
}

/** The team whose workspace is open, fixed for this page load. */
export const activeTeam: string | undefined = read();

/** A name (database, storage key) that is separate per workspace; the own workspace keeps `base`. */
export function perWorkspace(base: string, separator = ":"): string {
  return activeTeam ? `${base}${separator}team-${activeTeam}` : base;
}

/** Opens another workspace (undefined = the user's own), after `beforeLeave` has finished. */
export async function switchWorkspace(
  team: string | undefined,
  beforeLeave?: () => Promise<void>,
): Promise<void> {
  await beforeLeave?.();
  try {
    if (team) localStorage.setItem(KEY, team);
    else localStorage.removeItem(KEY);
  } catch {
    return;
  }
  const url = new URL(window.location.href);
  url.hash = "";
  window.location.replace(url);
}

/** Forgets a team's local copy (after leaving or being removed from the team). */
export function dropWorkspace(team: string): void {
  try {
    indexedDB.deleteDatabase(`gamedev-org-kit--team-${team}`);
    for (const key of Object.keys(localStorage))
      if (key.endsWith(`:team-${team}`)) localStorage.removeItem(key);
  } catch {
    // Nothing to clean up.
  }
}

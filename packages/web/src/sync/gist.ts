/**
 * A private GitHub Gist as the remote copy. The browser talks to the GitHub API with the user's
 * own token; nothing else is in between.
 */

const API = "https://api.github.com";
export const GIST_DESCRIPTION = "gamedev-org-kit sync";
export const MANIFEST_FILE = "gamedev-org-kit.json";

export class GistError extends Error {
  constructor(
    readonly kind: "auth" | "not-found" | "rate" | "network" | "other",
    message: string,
  ) {
    super(message);
  }
}

export interface GistFiles {
  /** File name → text. */
  [name: string]: string;
}

async function call<T>(
  token: string,
  path: string,
  init: RequestInit = {},
  fetcher: typeof fetch = fetch,
): Promise<T> {
  let response: Response;
  try {
    response = await fetcher(path.startsWith("http") ? path : `${API}${path}`, {
      ...init,
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token}`,
        "X-GitHub-Api-Version": "2022-11-28",
        ...(init.body ? { "Content-Type": "application/json" } : {}),
      },
    });
  } catch (e) {
    throw new GistError("network", e instanceof Error ? e.message : String(e));
  }
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    const kind =
      response.status === 401
        ? "auth"
        : response.status === 404
          ? "not-found"
          : response.status === 403 || response.status === 429
            ? text.includes("rate limit")
              ? "rate"
              : "auth"
            : "other";
    throw new GistError(kind, `${response.status} ${text.slice(0, 200)}`);
  }
  return (await response.json()) as T;
}

interface GistFile {
  content?: string;
  truncated?: boolean;
  raw_url?: string;
}
interface Gist {
  id: string;
  html_url: string;
  description: string | null;
  files: Record<string, GistFile | null>;
}

/** The sync gist's id: the one remembered, else one found by its description, else a new one. */
export async function findOrCreateGist(
  token: string,
  remembered: string | undefined,
  fetcher?: typeof fetch,
): Promise<{ id: string; url: string }> {
  if (remembered) {
    try {
      const gist = await call<Gist>(token, `/gists/${remembered}`, {}, fetcher);
      return { id: gist.id, url: gist.html_url };
    } catch (e) {
      if (!(e instanceof GistError && e.kind === "not-found")) throw e;
    }
  }
  for (let page = 1; page <= 10; page++) {
    const list = await call<Gist[]>(token, `/gists?per_page=100&page=${page}`, {}, fetcher);
    const found = list.find((gist) => gist.description === GIST_DESCRIPTION);
    if (found) return { id: found.id, url: found.html_url };
    if (list.length < 100) break;
  }
  const created = await call<Gist>(
    token,
    "/gists",
    {
      method: "POST",
      body: JSON.stringify({
        description: GIST_DESCRIPTION,
        public: false,
        files: { [MANIFEST_FILE]: { content: JSON.stringify({ version: 1, docs: {} }, null, 2) } },
      }),
    },
    fetcher,
  );
  return { id: created.id, url: created.html_url };
}

/** Every file of the gist with its full text (large files come from their raw URL). */
export async function readGist(
  token: string,
  id: string,
  fetcher: typeof fetch = fetch,
): Promise<GistFiles> {
  const gist = await call<Gist>(token, `/gists/${id}`, {}, fetcher);
  const files: GistFiles = {};
  for (const [name, file] of Object.entries(gist.files)) {
    if (!file) continue;
    if (file.truncated && file.raw_url) {
      const response = await fetcher(file.raw_url);
      files[name] = await response.text();
    } else {
      files[name] = file.content ?? "";
    }
  }
  return files;
}

/** Writes and deletes (null) files in one update. */
export async function writeGist(
  token: string,
  id: string,
  changes: Record<string, string | null>,
  fetcher?: typeof fetch,
): Promise<void> {
  const files = Object.fromEntries(
    Object.entries(changes).map(([name, content]) => [name, content === null ? null : { content }]),
  );
  await call(token, `/gists/${id}`, { method: "PATCH", body: JSON.stringify({ files }) }, fetcher);
}

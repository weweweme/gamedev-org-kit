/**
 * Storage layer contract (ADR 0001).
 *
 * UI code talks only to `StorageAdapter`. Today the implementations are
 * `FileStorage` (local folder) and `BrowserStorage` (IndexedDB cache);
 * a `ServerStorage` can be added later without touching the UI.
 */

/** A single stored document, addressed by a relative path such as `orgs/my-team.yaml`. */
export interface StoredFile {
  path: string;
  content: string;
  /** Last modified time in epoch milliseconds, when the backend knows it. */
  updatedAt?: number;
}

export interface StorageAdapter {
  /** Human-readable backend name, e.g. "file", "browser", "memory". */
  readonly kind: string;
  list(prefix?: string): Promise<string[]>;
  load(path: string): Promise<StoredFile | undefined>;
  save(file: StoredFile): Promise<void>;
  remove(path: string): Promise<void>;
}

/** In-memory adapter for tests and as a reference implementation. */
export class MemoryStorage implements StorageAdapter {
  readonly kind = "memory";
  readonly #files = new Map<string, StoredFile>();

  async list(prefix = ""): Promise<string[]> {
    return [...this.#files.keys()].filter((path) => path.startsWith(prefix)).sort();
  }

  async load(path: string): Promise<StoredFile | undefined> {
    const file = this.#files.get(path);
    return file ? { ...file } : undefined;
  }

  async save(file: StoredFile): Promise<void> {
    this.#files.set(file.path, { ...file, updatedAt: file.updatedAt ?? Date.now() });
  }

  async remove(path: string): Promise<void> {
    this.#files.delete(path);
  }
}

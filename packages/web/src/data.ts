import type { Org, Process, Role } from "@gamedev-org-kit/schema";
import { parse } from "yaml";

/**
 * Loads the repository's data/ YAML at build time.
 * The app is static, so the bundled data is the template library;
 * user files (v0.3) will come through StorageAdapter instead.
 */
const raw = {
  roles: import.meta.glob<string>("../../../data/roles/*.yaml", {
    query: "?raw",
    import: "default",
    eager: true,
  }),
  orgs: import.meta.glob<string>("../../../data/orgs/*.yaml", {
    query: "?raw",
    import: "default",
    eager: true,
  }),
  processes: import.meta.glob<string>("../../../data/processes/*.yaml", {
    query: "?raw",
    import: "default",
    eager: true,
  }),
};

const parseAll = <T>(files: Record<string, string>): T[] =>
  Object.keys(files)
    .sort()
    .map((path) => parse(files[path] as string) as T);

export const roles: Role[] = parseAll<Role>(raw.roles);
export const orgs: Org[] = parseAll<Org>(raw.orgs);
export const processes: Process[] = parseAll<Process>(raw.processes);

export const rolesById: ReadonlyMap<string, Role> = new Map(roles.map((role) => [role.id, role]));

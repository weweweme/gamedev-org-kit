/**
 * Current data schema version.
 * Every YAML file in `data/` carries `schemaVersion`; bump this when the format changes
 * and add a migration in `@gamedev-org-kit/core`.
 *
 * JSON Schemas for roles, orgs, and processes are added in v0.1.
 */
export const SCHEMA_VERSION = 1 as const;

export type SchemaVersion = typeof SCHEMA_VERSION;

/** Fields shared by every data file. */
export interface BaseDocument {
  schemaVersion: SchemaVersion;
  id: string;
}

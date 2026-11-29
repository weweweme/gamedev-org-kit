import {
  createSchemaValidator,
  type Org,
  type Role,
  type SchemaIssue,
  type ValidatorLocale,
} from "@gamedev-org-kit/schema";
import { parse, stringify } from "yaml";
import { checkReferences, type ReferenceIssue } from "./references";

/**
 * Reading and writing a single org chart as a YAML file (ADR 0001: files are the source of truth).
 */

export const ORG_SCHEMA_URL =
  "https://raw.githubusercontent.com/weweweme/gamedev-org-kit/main/packages/schema/schemas/org.schema.json";

/** YAML text for an org chart, with a schema hint so editors can validate and autocomplete. */
export function serializeOrg(org: Org): string {
  return `# yaml-language-server: $schema=${ORG_SCHEMA_URL}\n${stringify(org, { lineWidth: 0 })}`;
}

export interface OrgCheck {
  /** Format problems. A file with any of these cannot be loaded. */
  schemaIssues: SchemaIssue[];
  /** Cross-file problems, e.g. a role id that the library does not have. */
  referenceIssues: ReferenceIssue[];
}

const validators = new Map<ValidatorLocale, ReturnType<typeof createSchemaValidator>>();

/** Schema and reference checks for an org chart against the role library. */
export function checkOrg(
  data: unknown,
  roles: readonly Role[],
  locale: ValidatorLocale = "en",
): OrgCheck {
  let validator = validators.get(locale);
  if (!validator) {
    validator = createSchemaValidator({ locale });
    validators.set(locale, validator);
  }
  const schemaIssues = validator("org", data);
  if (schemaIssues.length > 0) return { schemaIssues, referenceIssues: [] };
  const referenceIssues = checkReferences({
    roles: [...roles],
    orgs: [data as Org],
    processes: [],
  });
  return { schemaIssues, referenceIssues };
}

export type ParseResult =
  | ({ ok: true; org: Org } & OrgCheck)
  | ({ ok: false; error?: string } & OrgCheck);

/** Parses YAML text into an org chart. `ok` is false when the text is not valid YAML or fails the schema. */
export function parseOrgYaml(
  text: string,
  roles: readonly Role[],
  locale: ValidatorLocale = "en",
): ParseResult {
  let data: unknown;
  try {
    data = parse(text);
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : String(e),
      schemaIssues: [],
      referenceIssues: [],
    };
  }
  const check = checkOrg(data, roles, locale);
  if (check.schemaIssues.length > 0) return { ok: false, ...check };
  return { ok: true, org: data as Org, ...check };
}

import {
  createSchemaValidator,
  type Process,
  type Role,
  type ValidatorLocale,
} from "@gamedev-org-kit/schema";
import { parse, stringify } from "yaml";
import type { OrgCheck } from "./org-file";
import { checkReferences } from "./references";

/** Reading and writing a single process model as a YAML file, like org-file.ts. */

export const PROCESS_SCHEMA_URL =
  "https://raw.githubusercontent.com/weweweme/gamedev-org-kit/main/packages/schema/schemas/process.schema.json";

export function serializeProcess(process: Process): string {
  return `# yaml-language-server: $schema=${PROCESS_SCHEMA_URL}\n${stringify(process, { lineWidth: 0 })}`;
}

const validators = new Map<ValidatorLocale, ReturnType<typeof createSchemaValidator>>();

/** Schema and reference checks for a process model against the role library. */
export function checkProcess(
  data: unknown,
  roles: readonly Role[],
  locale: ValidatorLocale = "en",
): OrgCheck {
  let validator = validators.get(locale);
  if (!validator) {
    validator = createSchemaValidator({ locale });
    validators.set(locale, validator);
  }
  const schemaIssues = validator("process", data);
  if (schemaIssues.length > 0) return { schemaIssues, referenceIssues: [] };
  const referenceIssues = checkReferences({
    roles: [...roles],
    orgs: [],
    processes: [data as Process],
  });
  return { schemaIssues, referenceIssues };
}

export type ProcessParseResult =
  | ({ ok: true; process: Process } & OrgCheck)
  | ({ ok: false; error?: string } & OrgCheck);

export function parseProcessYaml(
  text: string,
  roles: readonly Role[],
  locale: ValidatorLocale = "en",
): ProcessParseResult {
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
  const check = checkProcess(data, roles, locale);
  if (check.schemaIssues.length > 0) return { ok: false, ...check };
  return { ok: true, process: data as Process, ...check };
}

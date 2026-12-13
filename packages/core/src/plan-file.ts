import type { SchemaIssue } from "@gamedev-org-kit/schema";
import { createSchemaValidator, type Plan, type ValidatorLocale } from "@gamedev-org-kit/schema";
import { parse, stringify } from "yaml";

/** Reading and writing a project plan as a YAML file, like process-file.ts. */

export const PLAN_SCHEMA_URL =
  "https://raw.githubusercontent.com/weweweme/gamedev-org-kit/main/packages/schema/schemas/plan.schema.json";

export function serializePlan(plan: Plan): string {
  return `# yaml-language-server: $schema=${PLAN_SCHEMA_URL}\n${stringify(plan, { lineWidth: 0 })}`;
}

const validators = new Map<ValidatorLocale, ReturnType<typeof createSchemaValidator>>();

/** Schema check only: whether the plan's ids exist depends on which charts are open. */
export function checkPlan(data: unknown, locale: ValidatorLocale = "en"): SchemaIssue[] {
  let validator = validators.get(locale);
  if (!validator) {
    validator = createSchemaValidator({ locale });
    validators.set(locale, validator);
  }
  return validator("plan", data);
}

export type PlanParseResult =
  | { ok: true; plan: Plan }
  | { ok: false; error?: string; schemaIssues: SchemaIssue[] };

export function parsePlanYaml(text: string, locale: ValidatorLocale = "en"): PlanParseResult {
  let data: unknown;
  try {
    data = parse(text);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e), schemaIssues: [] };
  }
  const schemaIssues = checkPlan(data, locale);
  if (schemaIssues.length > 0) return { ok: false, schemaIssues };
  return { ok: true, plan: data as Plan };
}

import type { ErrorObject } from "ajv";
import localizeKoModule from "ajv-i18n/localize/ko/index.js";
import commonSchema from "../schemas/common.schema.json" with { type: "json" };
import orgSchema from "../schemas/org.schema.json" with { type: "json" };
import planSchema from "../schemas/plan.schema.json" with { type: "json" };
import processSchema from "../schemas/process.schema.json" with { type: "json" };
import roleSchema from "../schemas/role.schema.json" with { type: "json" };
import type { DocumentKind } from "./types";
import { org, plan, process, role } from "./validators.generated.js";

const compiled = { role, org, process, plan };

const localizeKo = localizeKoModule as unknown as (errors?: ErrorObject[] | null) => void;

export type ValidatorLocale = "en" | "ko";

export const schemas = {
  common: commonSchema,
  role: roleSchema,
  org: orgSchema,
  process: processSchema,
  plan: planSchema,
} as const;

export interface SchemaIssue {
  path: string;
  message: string;
}

export type SchemaValidator = (kind: DocumentKind, data: unknown) => SchemaIssue[];

/**
 * Creates a validator for role / org / process / plan documents. Returns [] when valid.
 * `locale: "ko"` translates messages for the web UI; CI and tests use English.
 *
 * The checks are precompiled from the schemas (validators.generated.js, made by
 * scripts/build-validators.mjs), so Ajv's compiler is not shipped to the browser.
 */
export function createSchemaValidator({
  locale = "en",
}: {
  locale?: ValidatorLocale;
} = {}): SchemaValidator {
  return (kind, data) => {
    const validate = compiled[kind];
    if (!validate) throw new Error(`Unknown document kind: ${kind}`);
    if (validate(data)) return [];
    // Copied: the compiled function keeps its errors between calls.
    const errors = [...(validate.errors ?? [])];
    if (locale === "ko") localizeKo(errors);
    return errors.map(toIssue);
  };
}

function toIssue(error: ErrorObject): SchemaIssue {
  const detail =
    error.keyword === "additionalProperties"
      ? ` (${String(error.params.additionalProperty)})`
      : error.keyword === "enum"
        ? ` (${(error.params.allowedValues as unknown[]).join(", ")})`
        : "";
  return { path: error.instancePath || "/", message: `${error.message ?? "invalid"}${detail}` };
}

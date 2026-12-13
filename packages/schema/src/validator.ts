import { Ajv2020, type ErrorObject } from "ajv/dist/2020.js";
import addFormatsModule from "ajv-formats";
import localizeKoModule from "ajv-i18n/localize/ko/index.js";
import commonSchema from "../schemas/common.schema.json" with { type: "json" };
import orgSchema from "../schemas/org.schema.json" with { type: "json" };
import planSchema from "../schemas/plan.schema.json" with { type: "json" };
import processSchema from "../schemas/process.schema.json" with { type: "json" };
import roleSchema from "../schemas/role.schema.json" with { type: "json" };
import type { DocumentKind } from "./types";

const addFormats = addFormatsModule as unknown as (ajv: Ajv2020) => Ajv2020;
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
 */
export function createSchemaValidator({
  locale = "en",
}: {
  locale?: ValidatorLocale;
} = {}): SchemaValidator {
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  addFormats(ajv);
  for (const [name, schema] of Object.entries(schemas)) {
    ajv.addSchema(schema, `${name}.schema.json`);
  }

  return (kind, data) => {
    const validate = ajv.getSchema(`${kind}.schema.json`);
    if (!validate) throw new Error(`Unknown document kind: ${kind}`);
    if (validate(data)) return [];
    const errors = validate.errors ?? [];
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

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Ajv2020 } from "ajv/dist/2020.js";
import addFormatsModule from "ajv-formats";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

const root = join(import.meta.dirname, "..");
const addFormats = addFormatsModule as unknown as (ajv: Ajv2020) => Ajv2020;

function createValidator() {
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  addFormats(ajv);
  for (const name of ["common", "role", "org", "process"]) {
    const schema = JSON.parse(readFileSync(join(root, "schemas", `${name}.schema.json`), "utf8"));
    ajv.addSchema(schema, `${name}.schema.json`);
  }
  return ajv;
}

const ajv = createValidator();

function validatorFor(kind: string) {
  const validate = ajv.getSchema(`${kind}.schema.json`);
  if (!validate) throw new Error(`schema not found: ${kind}`);
  return validate;
}

describe("example files", () => {
  const examples = readdirSync(join(root, "examples")).filter((file) => file.endsWith(".yaml"));

  it.each(examples)("%s is valid", (file) => {
    const kind = file.split(".")[0] ?? "";
    const validate = validatorFor(kind);
    const data = parse(readFileSync(join(root, "examples", file), "utf8"));
    const valid = validate(data);
    expect(validate.errors ?? []).toEqual([]);
    expect(valid).toBe(true);
  });
});

describe("role schema rejects invalid data", () => {
  const base = {
    schemaVersion: 1,
    id: "x",
    name: { ko: "x" },
    discipline: "art",
    summary: { ko: "x" },
  };
  const cases: [string, Record<string, unknown>][] = [
    ["non kebab-case id", { ...base, id: "Bad_ID" }],
    ["empty localized text", { ...base, name: {} }],
    ["unknown discipline", { ...base, discipline: "marketing" }],
    ["unknown field (typo)", { ...base, discpline: "art" }],
    ["wrong schemaVersion", { ...base, schemaVersion: 2 }],
  ];

  it.each(cases)("%s", (_label, data) => {
    expect(validatorFor("role")(data)).toBe(false);
  });
});

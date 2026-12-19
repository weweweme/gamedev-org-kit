// Types for validators.generated.js (Ajv standalone code; see scripts/build-validators.mjs).
import type { ErrorObject } from "ajv";

export interface CompiledValidator {
  (data: unknown): boolean;
  errors?: ErrorObject[] | null;
}

export declare const role: CompiledValidator;
export declare const org: CompiledValidator;
export declare const process: CompiledValidator;
export declare const plan: CompiledValidator;

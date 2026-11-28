/**
 * @module plugins/parameters/json-schema-validator
 * @description The JSON Schema (Draft-07) value validator shared by the
 * parameter pipeline: one of the three shared validator surfaces (the GCS
 * manifest parse, the GCS form commit, and, mirrored in Rust, the agent config
 * writer). It runs on `@cfworker/json-schema`, an interpreting validator that
 * never generates code, so the renderer's Content-Security-Policy needs no
 * `'unsafe-eval'` for it.
 *
 * Each distinct parameter schema gets one `Validator`, memoised by the
 * schema's JSON form (callers rebuild schema objects freely). Before a schema
 * is used it is checked against the Draft-07 meta-schema, so a structurally
 * broken schema is refused at the parse gate.
 *
 * Two subset semantics are preserved: the UI-only `step` (a quantization hint
 * applied by `clampValue`, not a validation constraint) is dropped before
 * validating, and an `enum` constrains membership ALONE (the subset allowed a
 * mixed-type enum), so the JSON Schema form of an enum schema is
 * `{ enum: [...] }` with no `type`.
 *
 * @license GPL-3.0-only
 */

import { Validator, type OutputUnit, type Schema } from "@cfworker/json-schema";

import draft07MetaSchema from "./json-schema-draft-07.json";
import type { ParameterSchema, ValidationResult } from "./schema";

const DRAFT = "7";

const metaValidator = new Validator(draft07MetaSchema as Schema, DRAFT);

/**
 * The Draft-07 validation schema for a parameter: the parameter schema with the
 * UI-only `step` dropped, and an enum reduced to membership-only (`{ enum }`),
 * matching the subset's enum-short-circuit semantics.
 */
export function toJsonSchema(schema: ParameterSchema): Record<string, unknown> {
  if (schema.enum) {
    return { enum: [...schema.enum] };
  }
  const { step: _step, ...rest } = schema;
  return rest as Record<string, unknown>;
}

/** Format the first validation error into the friendly, value-relative
 * message style the form surfaces ("must be >= 2", "is not one of the allowed
 * values"). */
function friendly(
  errors: readonly OutputUnit[],
  jsonSchema: Record<string, unknown>,
): string {
  const first = errors[0];
  if (!first) return "is invalid";
  switch (first.keyword) {
    case "enum":
      return "is not one of the allowed values";
    case "minimum":
      return `must be >= ${String(jsonSchema.minimum)}`;
    case "maximum":
      return `must be <= ${String(jsonSchema.maximum)}`;
    case "type":
      return `must be ${String(jsonSchema.type)}`;
    case "pattern":
      return `must match pattern "${String(jsonSchema.pattern)}"`;
    default:
      return first.error || "is invalid";
  }
}

interface CompiledSchema {
  validator: Validator;
  jsonSchema: Record<string, unknown>;
}

/**
 * Validators keyed by the JSON form of the validation schema, so each
 * distinct schema is checked and built once. A schema that fails the
 * meta-schema check, or that the validator cannot load, is cached as `null`.
 */
const compiled = new Map<string, CompiledSchema | null>();

function compiledFor(schema: ParameterSchema): CompiledSchema | null {
  const jsonSchema = toJsonSchema(schema);
  const key = JSON.stringify(jsonSchema);
  const hit = compiled.get(key);
  if (hit !== undefined) return hit;
  let entry: CompiledSchema | null = null;
  try {
    if (metaValidator.validate(jsonSchema).valid) {
      entry = { validator: new Validator(jsonSchema, DRAFT), jsonSchema };
    }
  } catch {
    entry = null;
  }
  compiled.set(key, entry);
  return entry;
}

/**
 * Validate a committed value against a (well-formed) parameter schema.
 * Returns the same `{ ok, error? }` shape the form and parser consume.
 */
export function validateJsonSchemaValue(
  schema: ParameterSchema,
  value: unknown,
): ValidationResult {
  const entry = compiledFor(schema);
  if (!entry) return { ok: false, error: "has an invalid schema" };
  let result;
  try {
    result = entry.validator.validate(value);
  } catch {
    // An unresolvable `$ref` surfaces only when validation reaches it.
    return { ok: false, error: "has an invalid schema" };
  }
  return result.valid
    ? { ok: true }
    : { ok: false, error: friendly(result.errors, entry.jsonSchema) };
}

/** Whether the parameter schema is a valid Draft-07 schema (structural
 * well-formedness: the parse gate's check, complementing the domain rules
 * JSON Schema can't express such as `minimum <= maximum`). */
export function schemaCompiles(schema: ParameterSchema): boolean {
  return compiledFor(schema) !== null;
}

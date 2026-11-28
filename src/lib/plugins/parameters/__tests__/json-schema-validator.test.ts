/**
 * The shared validator builds each distinct parameter schema once, even
 * though callers rebuild schema objects on every validation, and keeps the
 * friendly message style and the meta-schema parse gate.
 *
 * @license GPL-3.0-only
 */
import type * as CfWorker from "@cfworker/json-schema";
import { describe, expect, it, vi } from "vitest";

const constructed = vi.hoisted(() => ({ count: 0 }));

vi.mock("@cfworker/json-schema", async (importOriginal) => {
  const actual = await importOriginal<typeof CfWorker>();
  class CountingValidator extends actual.Validator {
    constructor(...args: ConstructorParameters<typeof actual.Validator>) {
      super(...args);
      constructed.count += 1;
    }
  }
  return { ...actual, Validator: CountingValidator };
});

import { schemaCompiles, validateJsonSchemaValue } from "../json-schema-validator";
import type { ParameterSchema } from "../schema";

describe("validateJsonSchemaValue", () => {
  it("builds an equal schema once across fresh schema objects", () => {
    const base = constructed.count;
    const fresh = () => ({ type: "integer" as const, minimum: 2, maximum: 9, step: 1 });

    expect(validateJsonSchemaValue(fresh(), 5)).toEqual({ ok: true });
    expect(validateJsonSchemaValue(fresh(), 1)).toMatchObject({ ok: false });
    expect(schemaCompiles(fresh())).toBe(true);
    expect(constructed.count - base).toBe(1);

    // A different schema is built on its own.
    expect(validateJsonSchemaValue({ type: "integer", minimum: 3 }, 3)).toEqual({ ok: true });
    expect(constructed.count - base).toBe(2);
  });

  it("reports value-relative messages", () => {
    const range: ParameterSchema = { type: "number", minimum: 2, maximum: 9 };
    expect(validateJsonSchemaValue(range, 1)).toEqual({ ok: false, error: "must be >= 2" });
    expect(validateJsonSchemaValue(range, 10)).toEqual({ ok: false, error: "must be <= 9" });
    expect(validateJsonSchemaValue({ type: "integer" }, 1.5)).toEqual({
      ok: false,
      error: "must be integer",
    });
    expect(validateJsonSchemaValue({ type: "string", pattern: "^a" }, "b")).toEqual({
      ok: false,
      error: 'must match pattern "^a"',
    });
    expect(validateJsonSchemaValue({ type: "string", enum: ["x", 1] }, "y")).toEqual({
      ok: false,
      error: "is not one of the allowed values",
    });
    expect(validateJsonSchemaValue({ type: "string", enum: ["x", 1] }, 1)).toEqual({ ok: true });
  });

  it("refuses a schema that is not valid Draft-07", () => {
    const broken = { type: "string", minLength: "three" } as unknown as ParameterSchema;
    expect(schemaCompiles(broken)).toBe(false);
    expect(validateJsonSchemaValue(broken, "abc")).toEqual({
      ok: false,
      error: "has an invalid schema",
    });
  });
});

/**
 * @module AgentSchemas
 * @description zod schemas for the agent REST responses the generated
 * contract (`agent-api.generated.ts`) does not type yet. A response the agent
 * types is validated by its generated schema instead.
 *
 * Schemas are intentionally permissive at the seam: unknown fields pass
 * through and optional fields are explicitly optional.
 *
 * Per-domain schemas live in this directory (capabilities, navigation,
 * setup, peripherals, meshnet).
 *
 * @license GPL-3.0-only
 */

export * from "./capabilities";
export * from "./navigation";
export * from "./setup";
export * from "./peripherals";
export * from "./meshnet";

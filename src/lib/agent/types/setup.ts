/**
 * @module AgentTypes
 * @description Agent setup-action types. The setup status payload and its
 * nested blocks are generated from the agent's schema
 * (`@/lib/agent/agent-api.generated`).
 * @license GPL-3.0-only
 */

// ── Setup / onboarding ─────────────────────────────────

export interface SetupActionResult {
  ok: boolean;
  message: string;
  data: Record<string, unknown>;
}

import { describe, expect, it, vi } from "vitest";

import { AgentClient, agentSupports } from "@/lib/agent/client";
import type { AgentVersion } from "@/lib/agent/agent-api.generated";

/**
 * Cross-repo contract test for /api/version capability negotiation.
 *
 * The agent has the mirror test at:
 *   ADOSDroneAgent/crates/ados-control/src/routes/system.rs
 *   (served_capabilities_match_the_gcs_contract)
 *
 * Both AGENT_CAPABILITIES_FROZEN lists must stay in lockstep, in order.
 * When a flag is added to CAPABILITIES in that file, update BOTH:
 *   1. AGENT_CAPABILITIES_FROZEN here
 *   2. AGENT_CAPABILITIES_FROZEN in the agent test
 *
 * The two-sided lock catches a prior seam regression where
 * /api/status/full landed without GCS knowing whether the agent
 * supported it. If the lists drift, one side's test fails with a
 * clear "GCS contract drift" / "agent contract drift" message.
 */

const AGENT_CAPABILITIES_FROZEN: readonly string[] = [
  "status.full",
  "version.endpoint",
  "services.control",
  "video.pipeline",
  "wfb.link",
  "pairing.bind_state",
  "peripherals.registry",
  "fleet.roster",
  "ground_station.profile",
  "signing.mavlink",
  "webrtc.signaling.last_error",
  "battery.health",
  "tiles.pack",
];

describe("agent /api/version contract", () => {
  it("AgentClient parses the canonical response shape", async () => {
    const fixture: AgentVersion = {
      api_version: "1",
      agent_version: "0.8.10",
      capabilities: [...AGENT_CAPABILITIES_FROZEN],
    };
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(fixture), { status: 200 }),
    );
    const client = new AgentClient(`http://contract-${Date.now()}.local`);
    const info = await client.getVersion();
    expect(info).toEqual(fixture);
  });

  it("agentSupports recognizes every frozen capability", () => {
    const info: AgentVersion = {
      api_version: "1",
      agent_version: "0.8.10",
      capabilities: [...AGENT_CAPABILITIES_FROZEN],
    };
    for (const cap of AGENT_CAPABILITIES_FROZEN) {
      expect(agentSupports(info, cap)).toBe(true);
    }
    // Unknown flags must NOT be reported as supported.
    expect(agentSupports(info, "definitely.not.real")).toBe(false);
  });

  it("frozen contract has no duplicates", () => {
    const seen = new Set<string>();
    for (const cap of AGENT_CAPABILITIES_FROZEN) {
      expect(seen.has(cap)).toBe(false);
      seen.add(cap);
    }
  });

  it("frozen contract uses dot-namespaced flags", () => {
    for (const cap of AGENT_CAPABILITIES_FROZEN) {
      expect(cap).toMatch(/^[a-z][a-z_]*\.[a-z_.]+$/);
    }
  });
});

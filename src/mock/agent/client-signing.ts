/**
 * @module mock/agent/client-signing
 * @description MAVLink signing answers for demo mode. Simulates an
 * ArduPilot FC with SIGNING_* params exposed: the mock returns
 * capability=supported so the SigningPanel renders all three initial
 * enrollment states (unsupported is unreachable from the default mock drone;
 * set a Betaflight mock drone to exercise that branch). `MockAgentClient`
 * extends this.
 * @license GPL-3.0-only
 */

import type {
  DisableAnswer,
  EnrollAnswer,
  SigningCounters,
} from "@/lib/agent/agent-api.generated";
import { MockAgentClientExtras } from "./client-extras";
import { delay, startTime } from "./utils";

export class MockAgentClientSigning extends MockAgentClientExtras {
  async getSigningCapability(): Promise<{
    supported: boolean;
    reason: string;
    firmware_name: string | null;
    firmware_version: string | null;
    signing_params_present: boolean;
    agent_commands_unsigned_rejected_risk: boolean | null;
  }> {
    await delay(50);
    return {
      supported: true,
      reason: "ok",
      firmware_name: "ArduPilot",
      firmware_version: "4.5.0",
      signing_params_present: true,
      agent_commands_unsigned_rejected_risk: false,
    };
  }

  async enrollSigningKey(
    keyHex: string,
    _linkId: number,
    agentHoldsKey = false,
  ): Promise<EnrollAnswer> {
    await delay(400);
    // Derive a fake fingerprint from the first 8 hex chars of SHA-256.
    // Using a synchronous pseudo-hash keeps the demo zero-dep.
    const keyId = keyHex.slice(0, 8);
    return {
      sent: true,
      verified: true,
      key_id: keyId,
      enrolled_at: new Date().toISOString(),
      agent_holds_key: agentHoldsKey,
    };
  }

  async disableSigningOnFc(): Promise<DisableAnswer> {
    await delay(200);
    return { sent: true, verified: true };
  }

  async getSigningCounters(): Promise<SigningCounters> {
    await delay(40);
    // Steady trickle so the debug view shows non-zero counters.
    const uptimeSec = (Date.now() - startTime) / 1000;
    return {
      observed: true,
      tx_signed_count: Math.floor(uptimeSec * 5),
      rx_signed_count: Math.floor(uptimeSec * 10),
      last_signed_rx_at: Date.now() / 1000,
    };
  }
}

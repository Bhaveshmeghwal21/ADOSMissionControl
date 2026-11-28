/**
 * @license GPL-3.0-only
 */

import { describe, expect, it } from "vitest";
import { deriveWfbFailoverState } from "../derivers";
import { useAgentCapabilitiesStore } from "../index";

describe("fields a node has not reported", () => {
  it("start unknown in the store, not as a healthy default", () => {
    const s = useAgentCapabilitiesStore.getState();
    expect(s.wfbFailoverState).toBeUndefined();
    expect(s.videoRestartAttempts).toBeUndefined();
  });

  it("reads only a known failover state, never clamping another value to local", () => {
    expect(deriveWfbFailoverState({ wfbFailoverState: "cloud_relay" })).toBe("cloud_relay");
    expect(deriveWfbFailoverState({ wfbFailoverState: "local" })).toBe("local");
    expect(deriveWfbFailoverState({ wfbFailoverState: "rebinding" })).toBeUndefined();
    expect(deriveWfbFailoverState({})).toBeUndefined();
  });
});

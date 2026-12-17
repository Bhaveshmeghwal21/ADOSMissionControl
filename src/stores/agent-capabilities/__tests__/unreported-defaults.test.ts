/**
 * @license GPL-3.0-only
 */

import { describe, expect, it } from "vitest";
import { useAgentCapabilitiesStore } from "../index";

describe("fields a node has not reported", () => {
  it("start unknown in the store, not as a healthy default", () => {
    const s = useAgentCapabilitiesStore.getState();
    expect(s.videoRestartAttempts).toBeUndefined();
  });
});

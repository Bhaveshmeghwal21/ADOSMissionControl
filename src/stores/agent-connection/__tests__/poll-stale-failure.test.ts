/**
 * @module agent-connection/poll-stale-failure.test
 * @description A status poll that fails after the operator switched nodes
 * belongs to the old connection: its failure must not count against the node
 * now selected.
 * @license GPL-3.0-only
 */

import { afterEach, describe, expect, it } from "vitest";

import type { AgentClient } from "@/lib/agent/client";
import { useAgentConnectionStore } from "@/stores/agent-connection";

afterEach(() => {
  useAgentConnectionStore.getState().stopPolling();
  useAgentConnectionStore.setState({ client: null, nodeDeviceId: null, consecutiveFailures: 0 });
});

describe("agent status poll", () => {
  it("does not count a failure from a poll of the previous node", async () => {
    const pending = Promise.withResolvers<never>();
    const client = { getFullStatus: () => pending.promise } as unknown as AgentClient;
    useAgentConnectionStore.setState({
      client,
      nodeDeviceId: "node-a",
      consecutiveFailures: 0,
      relay: false,
    });
    useAgentConnectionStore.getState().startPolling();

    // The operator switches nodes while the poll is in flight.
    useAgentConnectionStore.setState({ nodeDeviceId: "node-b" });
    pending.reject(new Error("unreachable"));
    await pending.promise.catch(() => undefined);
    await Promise.resolve();

    expect(useAgentConnectionStore.getState().consecutiveFailures).toBe(0);
  });

  it("counts a failure from a poll of the node still selected", async () => {
    const pending = Promise.withResolvers<never>();
    const client = { getFullStatus: () => pending.promise } as unknown as AgentClient;
    useAgentConnectionStore.setState({
      client,
      nodeDeviceId: "node-a",
      consecutiveFailures: 0,
      relay: false,
    });
    useAgentConnectionStore.getState().startPolling();

    pending.reject(new Error("unreachable"));
    await pending.promise.catch(() => undefined);
    await Promise.resolve();

    expect(useAgentConnectionStore.getState().consecutiveFailures).toBe(1);
  });
});

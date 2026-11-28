/**
 * @license GPL-3.0-only
 *
 * A node whose Black Box store is not running (the default) has no log rows
 * to serve. The Black Box view and the log viewer say so, with where the
 * node's logs are, instead of an empty table or "No logs"; a store that
 * simply did not answer is never reported as off.
 */

import { describe, it, expect, afterEach } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../../locales/en.json";
import { LogdUnavailableError } from "@/lib/agent/agent-client/logging";
import type { AgentClient } from "@/lib/agent/client";
import { useBlackBoxStore } from "@/stores/blackbox-store";
import { useAgentSystemStore } from "@/stores/agent-system-store";
import { useAgentConnectionStore } from "@/stores/agent-connection";
import { LogViewer } from "../shared/LogViewer";

function clientRejecting(err: Error): AgentClient {
  const reject = async () => {
    throw err;
  };
  return {
    logging: {
      sessions: reject,
      query: reject,
      aggregate: reject,
      stats: reject,
      healthz: async () => ({
        ok: false,
        db_open: false,
        writer_alive: false,
        integrity: false,
        source: "proxy",
      }),
    },
  } as unknown as AgentClient;
}

const system = useAgentSystemStore.getState();
const connection = useAgentConnectionStore.getState();

afterEach(() => {
  cleanup();
  useBlackBoxStore.getState().clear();
  useAgentSystemStore.setState(system, true);
  useAgentConnectionStore.setState(connection, true);
});

describe("Black Box store off", () => {
  it("records store off when the node answers that its store is not serving", async () => {
    const client = clientRejecting(
      new LogdUnavailableError(503, "logd unavailable: 503", true),
    );
    await act(async () => {
      useBlackBoxStore.getState().attach(client);
    });
    const s = useBlackBoxStore.getState();
    expect(s.storeOff).toBe(true);
    expect(s.available).toBe(false);
  });

  it("does not record store off when the store did not answer", async () => {
    const client = clientRejecting(
      new LogdUnavailableError(null, "logd unavailable: Failed to fetch"),
    );
    await act(async () => {
      useBlackBoxStore.getState().attach(client);
    });
    expect(useBlackBoxStore.getState().storeOff).toBe(false);
  });

  it("the log viewer says the store is off instead of No logs", () => {
    useAgentConnectionStore.setState({ client: null, cloudMode: false });
    useAgentSystemStore.setState({ logs: [], logStoreOff: true });
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <LogViewer logs={[]} onRefresh={() => {}} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByText(messages.blackbox.storeOff)).toBeTruthy();
    expect(screen.getByText(messages.blackbox.storeOffHint)).toBeTruthy();
    expect(screen.queryByText(messages.agent.noLogs)).toBeNull();
  });

  it("the log viewer keeps No logs when the store is serving an empty window", () => {
    useAgentConnectionStore.setState({ client: null, cloudMode: false });
    useAgentSystemStore.setState({ logs: [], logStoreOff: false });
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <LogViewer logs={[]} onRefresh={() => {}} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByText(messages.agent.noLogs)).toBeTruthy();
    expect(screen.queryByText(messages.blackbox.storeOff)).toBeNull();
  });
});

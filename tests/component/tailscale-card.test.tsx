/**
 * The node's Tailscale card: each state the node reports shows its one next
 * step, publishing writes through the node's own route, taking the node off
 * the tailnet asks first (and warns an operator connected over the tailnet),
 * and the published address can be saved on the node's record.
 *
 * @license GPL-3.0-only
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithIntl as render } from "../helpers/intl-wrapper";

vi.hoisted(() => {
  const mem = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    writable: true,
    value: {
      getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
      setItem: (k: string, v: string) => void mem.set(k, v),
      removeItem: (k: string) => void mem.delete(k),
      clear: () => mem.clear(),
      key: (i: number) => Array.from(mem.keys())[i] ?? null,
      get length() {
        return mem.size;
      },
    },
  });
});

import type { TailscaleStatus } from "@/lib/agent/agent-api.generated";
import { TailscaleCard } from "@/components/command/settings/remote-access/TailscaleCard";
import { useAgentConnectionStore } from "@/stores/agent-connection";
import { useLocalNodesStore } from "@/stores/local-nodes-store";

const URL_PUBLISHED = "https://drone-1.example-tailnet.ts.net";

function status(over: Partial<TailscaleStatus> = {}): TailscaleStatus {
  return {
    schema: 1,
    installed: true,
    version: "1.90.0",
    backend_state: "Running",
    auth_url: null,
    dns_name: "drone-1.example-tailnet.ts.net",
    tailnet: "example-tailnet.ts.net",
    ips: ["100.64.0.1"],
    https_available: true,
    serve: { enabled: false, url: null, mode: null },
    install_job: null,
    updated_at_ms: 0,
    ...over,
  };
}

function attach(current: TailscaleStatus, agentUrl = "http://192.168.1.50:8080") {
  const client = {
    getTailscaleStatus: vi.fn(async () => current),
    installTailscale: vi.fn(async () => status({ installed: true, backend_state: "NeedsLogin" })),
    connectTailscale: vi.fn(async () => ({ status: current, auth_url: null })),
    setTailscaleHttps: vi.fn(async (enabled: boolean) =>
      status({ serve: enabled ? { enabled: true, url: URL_PUBLISHED, mode: "proxy-protocol" } : { enabled: false, url: null, mode: null } }),
    ),
    logoutTailscale: vi.fn(async () => status({ backend_state: "NeedsLogin" })),
  };
  useAgentConnectionStore.setState({ agentUrl, nodeDeviceId: "node-1", client } as never);
  return client;
}

const initialConnection = useAgentConnectionStore.getState();
afterEach(() => {
  cleanup();
  useAgentConnectionStore.setState(initialConnection, true);
  useLocalNodesStore.setState({ nodes: [] });
});

describe("TailscaleCard", () => {
  it("offers Install when Tailscale is absent and calls the node's install route", async () => {
    const client = attach(status({ installed: false, backend_state: null, version: null }));
    render(<TailscaleCard nodeDeviceId="node-1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Install Tailscale" }));
    await waitFor(() => expect(client.installTailscale).toHaveBeenCalled());
  });

  it("points at the tailnet DNS settings when HTTPS certificates are off", async () => {
    attach(status({ https_available: false }));
    render(<TailscaleCard nodeDeviceId="node-1" />);
    expect(await screen.findByText("HTTPS is off in your tailnet.")).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Enable HTTPS certificates" }).getAttribute("href"),
    ).toBe("https://login.tailscale.com/admin/dns");
    expect(screen.queryByRole("button", { name: "Publish over HTTPS" })).toBeNull();
  });

  it("publishes over HTTPS and shows the published address", async () => {
    const client = attach(status());
    render(<TailscaleCard nodeDeviceId="node-1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Publish over HTTPS" }));
    await waitFor(() => expect(client.setTailscaleHttps).toHaveBeenCalledWith(true));
    expect(await screen.findByText(URL_PUBLISHED)).toBeTruthy();
  });

  it("disconnects only after a confirmation that warns a tailnet operator", async () => {
    const client = attach(
      status({ serve: { enabled: true, url: URL_PUBLISHED, mode: "proxy-protocol" } }),
      URL_PUBLISHED,
    );
    render(<TailscaleCard nodeDeviceId="node-1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Disconnect" }));
    expect(client.logoutTailscale).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog.textContent).toContain(
      "You are connected through Tailscale; you will lose this connection.",
    );
    fireEvent.click(screen.getAllByRole("button", { name: "Disconnect" }).at(-1)!);
    await waitFor(() => expect(client.logoutTailscale).toHaveBeenCalled());
  });

  it("saves the published address on this node's record", async () => {
    useLocalNodesStore.setState({
      nodes: [
        {
          deviceId: "node-1",
          name: "drone-1",
          hostname: "http://192.168.1.50:8080",
          apiKey: "k",
          profile: "drone",
          pairedAt: 1,
        },
      ],
    });
    attach(status({ serve: { enabled: true, url: URL_PUBLISHED, mode: "proxy-protocol" } }));
    render(<TailscaleCard nodeDeviceId="node-1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Use this address for this node" }));
    expect(useLocalNodesStore.getState().nodes[0].tailnetUrl).toBe(URL_PUBLISHED);
    expect(await screen.findByText("Saved as this node's Tailscale address.")).toBeTruthy();
  });
});

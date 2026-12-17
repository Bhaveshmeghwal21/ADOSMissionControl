/**
 * @license GPL-3.0-only
 *
 * The pairing deep link: the dialog is a real modal named for what it does, a
 * link's host or tailnet address reaches the Add-a-node field, and a "Share
 * node" link saves the node it carries.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";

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

import messages from "../../../../../locales/en.json";
import type { ProbeResult } from "@/lib/agent/local-pair-client";

let search = new URLSearchParams();
const replace = vi.fn();
const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace }),
  useSearchParams: () => search,
}));
vi.mock("../../AgentConnectPanel", () => ({
  AgentConnectPanel: () => <div data-testid="pair-body" />,
}));
const probeAgent = vi.hoisted(() => vi.fn());
vi.mock("@/lib/agent/local-pair-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/agent/local-pair-client")>()),
  probeAgent,
}));

import { usePairDialogStore } from "@/stores/pair-dialog-store";
import { useLocalNodesStore, type LocalNode } from "@/stores/local-nodes-store";
import { buildShareLink } from "@/lib/nodes/share-link";
import { PairingDialog } from "../../PairingDialog";
import PairDeepLinkPage from "@/app/pair/page";

function wrap(node: React.ReactNode) {
  return render(
    <NextIntlClientProvider locale="en" messages={messages}>
      {node}
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  search = new URLSearchParams();
  replace.mockClear();
  push.mockClear();
  probeAgent.mockReset();
  usePairDialogStore.setState({ open: false, prefillHost: null });
  useLocalNodesStore.setState({ nodes: [] });
  window.history.replaceState(null, "", "/pair");
});
afterEach(cleanup);

describe("PairingDialog chrome", () => {
  it("is a named modal dialog", () => {
    wrap(<PairingDialog open onClose={() => {}} />);
    const dialog = screen.getByRole("dialog", { name: "Pair new node" });
    expect(dialog.getAttribute("aria-modal")).toBe("true");
  });

  it("hands a link's host to the Add-a-node field", () => {
    wrap(<PairingDialog open onClose={() => {}} initialHost="drone.local" />);
    expect(usePairDialogStore.getState().prefillHost).toBe("drone.local");
  });
});

describe("/pair page", () => {
  it("opens the pairing body for a bare link", async () => {
    wrap(<PairDeepLinkPage />);
    expect(await screen.findByTestId("pair-body")).toBeTruthy();
  });

  it("hands the host to the shell's pairing dialog", async () => {
    search = new URLSearchParams("host=drone.local");
    wrap(<PairDeepLinkPage />);
    await waitFor(() =>
      expect(usePairDialogStore.getState()).toMatchObject({ open: true, prefillHost: "drone.local" }),
    );
    expect(replace).toHaveBeenCalledWith("/");
  });

  it("hands a tailnet address to the shell's pairing dialog", async () => {
    search = new URLSearchParams("url=https://drone-1.example-tailnet.ts.net");
    wrap(<PairDeepLinkPage />);
    await waitFor(() =>
      expect(usePairDialogStore.getState().prefillHost).toBe("https://drone-1.example-tailnet.ts.net"),
    );
  });

  it("saves the node a share link carries and clears the key from the address bar", async () => {
    const shared: LocalNode = {
      deviceId: "abc123",
      name: "drone-1",
      hostname: "http://192.168.1.50:8080",
      tailnetUrl: "https://drone-1.example-tailnet.ts.net",
      apiKey: "secret-key",
      profile: "drone",
      pairedAt: 1,
    };
    const link = buildShareLink("http://localhost:4000", shared);
    window.history.replaceState(null, "", link.slice("http://localhost:4000".length));
    probeAgent.mockResolvedValue({
      deviceId: "abc123",
      name: "drone-1",
      version: "1.0.0",
      board: "Pi",
      paired: true,
      mdnsHost: "drone-1.local",
      profile: "drone",
      role: null,
      hostname: "http://192.168.1.50:8080",
    } satisfies ProbeResult);

    wrap(<PairDeepLinkPage />);

    await waitFor(() => expect(useLocalNodesStore.getState().nodes).toHaveLength(1));
    expect(window.location.hash).toBe("");
    expect(probeAgent).toHaveBeenCalledWith(
      "http://192.168.1.50:8080",
      expect.anything(),
      "secret-key",
    );
    expect(useLocalNodesStore.getState().nodes[0]).toMatchObject({
      deviceId: "abc123",
      hostname: "http://192.168.1.50:8080",
      tailnetUrl: "https://drone-1.example-tailnet.ts.net",
      apiKey: "secret-key",
    });
    expect(push).toHaveBeenCalledWith("/");
  });
});

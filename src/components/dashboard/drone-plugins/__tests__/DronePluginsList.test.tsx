/**
 * @license GPL-3.0-only
 *
 * Render tests for DronePluginsList over the node's own install list
 * (`GET /api/plugins`): rows map to cards with their model and service
 * status, and ids outside the plugin namespace are dropped.
 */

import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";
import { loadDemo } from "@/lib/demo/load";
import { NextIntlClientProvider } from "next-intl";
import { render, screen, waitFor } from "@testing-library/react";
import messages from "../../../../../locales/en.json";

// The persisted stores capture localStorage at import; install a working one
// before they load.
vi.hoisted(() => {
  const map = new Map<string, string>();
  const storage = {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    key: (i: number) => Array.from(map.keys())[i] ?? null,
    removeItem: (k: string) => {
      map.delete(k);
    },
    setItem: (k: string, v: string) => {
      map.set(k, String(v));
    },
  };
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true, writable: true });
  Object.defineProperty(window, "localStorage", { value: storage, configurable: true, writable: true });
});

vi.mock("lucide-react", () =>
  new Proxy(
    {},
    {
      get: (_t, name) => {
        if (name === "__esModule") return false;
        return (props: Record<string, unknown>) => (
          <span data-testid={`icon-${String(name)}`} {...props} />
        );
      },
    },
  ),
);

// The node's own install list over the LAN.
const lanList = vi.fn(async () => ({ installs: [] as unknown[] }));
vi.mock("@/lib/agent/plugin-client", () => ({
  PluginAgentClient: class {
    constructor(
      public baseUrl: string,
      public apiKey: string,
    ) {}
    list = lanList;
  },
}));

// Stub the card so the merge contract is observable without rendering
// the full install card.
vi.mock("../DronePluginCard", () => ({
  DronePluginCard: ({
    install,
  }: {
    install: {
      pluginId: string;
      source: string;
      status: string;
      modelStatus?: Array<{ state: string; model_id: string }>;
      serviceStatus?: Array<{ name: string; ready: boolean }>;
    };
  }) => (
    <div data-testid="card">
      {install.pluginId}|{install.source}|{install.status}
      {install.modelStatus
        ? `|models:${install.modelStatus
            .map((m) => `${m.model_id}:${m.state}`)
            .join(",")}`
        : ""}
      {install.serviceStatus
        ? `|services:${install.serviceStatus
            .map((s) => `${s.name}:${s.ready ? "up" : "down"}`)
            .join(",")}`
        : ""}
    </div>
  ),
}));

import { DronePluginsList } from "../DronePluginsList";
import { useLocalNodesStore } from "@/stores/local-nodes-store";
import { useSettingsStore } from "@/stores/settings-store";

function renderList(agentId: string) {
  return render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <DronePluginsList agentId={agentId} emptyState={<span>empty</span>} />
    </NextIntlClientProvider>,
  );
}

const PAIRED = {
  nodes: [{ deviceId: "drone-1", hostname: "http://192.168.1.50:8080", apiKey: "k" }],
} as never;

function row(plugin_id: string, extra: Record<string, unknown> = {}) {
  return { plugin_id, version: "0.1.0", source: "registry", signer_id: null, status: "running", ...extra };
}

describe("DronePluginsList install rows", () => {
  beforeEach(() => {
    lanList.mockReset();
    useLocalNodesStore.setState(PAIRED);
  });

  it("passes the node-reported model_status through to the card", async () => {
    lanList.mockImplementation(async () => ({
      installs: [
        row("com.altnautica.detector", {
          model_status: [
            { state: "resolved", model_id: "coco-detector", path: "/x.onnx" },
            { state: "needs_model", model_id: "thermal", reason: "not cached" },
          ],
        }),
      ],
    }));
    renderList("drone-1");
    await waitFor(() =>
      expect(screen.getByTestId("card").textContent).toContain(
        "models:coco-detector:resolved,thermal:needs_model",
      ),
    );
  });

  it("passes the node-reported service_status through to the card", async () => {
    lanList.mockImplementation(async () => ({
      installs: [
        row("com.altnautica.daemon", {
          service_status: [
            { name: "worker", ready: true, reason: null },
            { name: "sensor", ready: false, reason: "unit not active" },
          ],
        }),
      ],
    }));
    renderList("drone-1");
    await waitFor(() =>
      expect(screen.getByTestId("card").textContent).toContain(
        "services:worker:up,sensor:down",
      ),
    );
  });

  it("drops rows whose plugin_id fails the canonical regex", async () => {
    lanList.mockImplementation(async () => ({
      installs: [
        row("<script>alert(1)</script>"),
        row("Has Spaces"),
        row("com.altnautica.legit"),
      ],
    }));
    renderList("drone-1");
    await waitFor(() => expect(screen.getAllByTestId("card")).toHaveLength(1));
    expect(screen.getByTestId("card").textContent).toContain("com.altnautica.legit");
  });
});

describe("DronePluginsList node list", () => {
  beforeEach(() => {
    lanList.mockReset();
    lanList.mockImplementation(async () => ({ installs: [] }));
    useLocalNodesStore.setState({ nodes: [] });
  });

  it("shows the empty state, not Loading, when nothing is reported", () => {
    renderList("drone-1");
    expect(screen.queryByText("Loading...")).toBeNull();
    expect(screen.getByText("empty")).toBeTruthy();
  });

  it("lists the plugins a LAN-paired node reports it has installed", async () => {
    useLocalNodesStore.setState({
      nodes: [
        { deviceId: "drone-1", hostname: "http://192.168.1.50:8080", apiKey: "k" },
      ],
    } as never);
    lanList.mockImplementation(async () => ({
      installs: [
        {
          plugin_id: "com.example.lan-install",
          version: "1.2.0",
          source: "local_file",
          signer_id: null,
          status: "enabled",
        },
      ],
    }));
    renderList("drone-1");
    await waitFor(() =>
      expect(screen.getByTestId("card").textContent).toBe(
        "com.example.lan-install|local_file|enabled",
      ),
    );
  });
});

describe("DronePluginsList failure reason", () => {
  const TAMPERED = "tampered: agent/py/x.py digest mismatch";

  beforeAll(async () => {
    await loadDemo("plugins");
  });

  beforeEach(() => {
    lanList.mockReset();
    useLocalNodesStore.setState({
      nodes: [{ deviceId: "drone-1", hostname: "http://192.168.1.51:8080", apiKey: "k" }],
    } as never);
  });

  it("renders a failed LAN plugin in the error state with its reason", async () => {
    lanList.mockImplementation(async () => ({
      installs: [
        {
          plugin_id: "com.example.tampered",
          version: "1.0.0",
          source: "local_file",
          signer_id: null,
          status: "failed",
          failure_reason: TAMPERED,
        },
        {
          plugin_id: "com.example.healthy",
          version: "1.0.0",
          source: "local_file",
          signer_id: null,
          status: "running",
          failure_reason: null,
        },
      ],
    }));
    renderList("drone-1");
    await waitFor(() => expect(screen.getAllByTestId("card")).toHaveLength(2));
    expect(screen.getAllByTestId("card").map((c) => c.textContent)).toEqual([
      "com.example.tampered|local_file|crashed",
      "com.example.healthy|local_file|running",
    ]);
    const reasons = screen.getAllByTestId("plugin-failure-reason");
    expect(reasons).toHaveLength(1);
    // A tamper refusal reads as one sentence, never the raw code and path.
    expect(reasons[0].textContent).toBe("Files changed since install — reinstall");
    expect(reasons[0].closest("li")?.dataset.pluginId).toBe("com.example.tampered");
  });

  it("words a node's stop reason it has no sentence for", async () => {
    lanList.mockImplementation(async () => ({
      installs: [
        {
          plugin_id: "com.example.revoked",
          version: "1.0.0",
          source: "registry",
          signer_id: null,
          status: "disabled",
          failure_reason: "revocation_list_unreadable",
        },
      ],
    }));
    renderList("drone-1");
    await waitFor(() =>
      expect(screen.getByTestId("plugin-failure-reason").textContent).toBe(
        "Stopped by the node: revocation_list_unreadable",
      ),
    );
    expect(screen.getByTestId("card").textContent).toBe("com.example.revoked|registry|disabled");
  });

  it("carries the demo failed-plugin example", () => {
    useSettingsStore.setState({ _hasHydrated: true, demoMode: true } as never);
    try {
      renderList("charlie-3");
      const reason = screen.getByTestId("plugin-failure-reason");
      expect(reason.textContent).toBe("Files changed since install — reinstall");
      expect(reason.closest("li")?.dataset.pluginId).toBe("com.altnautica.siyi-pod");
    } finally {
      useSettingsStore.setState({ demoMode: false } as never);
    }
  });
});

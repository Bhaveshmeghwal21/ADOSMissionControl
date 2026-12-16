/**
 * @license GPL-3.0-only
 *
 * Behavior tests for the lifecycle actions in DronePluginCard. Enable,
 * Disable and Uninstall go straight to the node's plugin API; the HTTP
 * answer is the outcome, a node the GCS cannot reach says so, and Disable
 * asks first with a note about the aircraft's arm state.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextIntlClientProvider } from "next-intl";
import { render, fireEvent, waitFor, cleanup } from "@testing-library/react";
import messages from "../../../../../locales/en.json";
import { useNodeRegistryStore } from "@/stores/node-registry";
import { useDroneManager } from "@/stores/drone-manager";

vi.mock("next/link", () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

const toast = vi.fn();
const lanEnable = vi.fn(async (_id: string): Promise<undefined> => undefined);
let lanAgent: { agentUrl: string; apiKey: string } | null = null;

vi.mock("@/components/ui/toast", () => ({
  useToast: () => ({ toast }),
}));

vi.mock("@/lib/agent/resolve-agent", () => ({
  resolveLanAgent: () => lanAgent,
}));

vi.mock("@/lib/agent/plugin-client", () => ({
  PluginAgentClient: class {
    enable = lanEnable;
    disable = vi.fn(async () => undefined);
    remove = vi.fn(async () => ({ warning: null }));
  },
}));

import { DronePluginCard, type DronePluginCardData } from "../DronePluginCard";

function makeInstall(
  overrides: Partial<DronePluginCardData> = {},
): DronePluginCardData {
  return {
    installId: "agent:com.example.alpha",
    deviceId: "device-1",
    pluginId: "com.example.alpha",
    version: "1.0.0",
    name: "Example Alpha",
    source: "local_file",
    signerId: "example-2026-A",
    status: "disabled",
    halves: ["agent", "gcs"],
    ...overrides,
  };
}

function renderCard(install: DronePluginCardData) {
  return render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <DronePluginCard install={install} />
    </NextIntlClientProvider>,
  );
}

describe("DronePluginCard actions", () => {
  beforeEach(() => {
    toast.mockClear();
    lanEnable.mockReset();
    lanEnable.mockResolvedValue(undefined);
    useNodeRegistryStore.setState({ nodes: {} });
    useDroneManager.setState({ drones: new Map() });
    lanAgent = null;
    cleanup();
  });

  it("drives a node reachable on the LAN straight from its plugin API", async () => {
    lanAgent = { agentUrl: "http://drone.local:8080", apiKey: "k" };
    const { getByText } = renderCard(makeInstall());

    fireEvent.click(getByText("Enable"));
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Example Alpha enabled", "success"));
    expect(lanEnable).toHaveBeenCalledWith("com.example.alpha");
  });

  it("surfaces the node's refusal and claims no success", async () => {
    lanAgent = { agentUrl: "http://drone.local:8080", apiKey: "k" };
    lanEnable.mockRejectedValueOnce(new Error("manifest denied"));
    const { getByText } = renderCard(makeInstall());

    fireEvent.click(getByText("Enable"));
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith("Enable failed: manifest denied", "error"),
    );
    expect(toast).not.toHaveBeenCalledWith("Example Alpha enabled", "success");
  });

  it("says the drone is unreachable when there is no direct reach", async () => {
    const { getByText } = renderCard(makeInstall());

    fireEvent.click(getByText("Enable"));
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(
        `Enable failed: ${messages.dronePlugins.nodeUnreachable}`,
        "error",
      ),
    );
    expect(lanEnable).not.toHaveBeenCalled();
  });

  it("asks before disabling, and notes an armed drone", () => {
    // The registry is keyed by node id, the install by its bare device id.
    useNodeRegistryStore.setState({
      nodes: { "node:device-1": { fc: { armState: "armed" } } } as never,
    });
    const { getByText, getByRole } = renderCard(makeInstall({ status: "running" }));

    fireEvent.click(getByText("Disable"));
    expect(getByRole("alertdialog").textContent).toContain(
      messages.dronePlugins.disableArmedNote,
    );
  });

  it("notes a drone whose arm state is unknown", () => {
    useNodeRegistryStore.setState({
      nodes: { "node:device-1": { fc: { armState: "unknown" } } } as never,
    });
    const { getByText, getByRole } = renderCard(makeInstall({ status: "running" }));

    fireEvent.click(getByText("Disable"));
    expect(getByRole("alertdialog").textContent).toContain(
      messages.dronePlugins.disableArmedUnknownNote,
    );
  });

  it("adds no note for a drone known to be disarmed", () => {
    useNodeRegistryStore.setState({
      nodes: { "node:device-1": { fc: { armState: "disarmed" } } } as never,
    });
    const { getByText, getByRole } = renderCard(makeInstall({ status: "running" }));

    fireEvent.click(getByText("Disable"));
    const text = getByRole("alertdialog").textContent ?? "";
    expect(text).not.toContain(messages.dronePlugins.disableArmedUnknownNote);
    expect(text).not.toContain(messages.dronePlugins.disableArmedNote);
  });
});

/**
 * @license GPL-3.0-only
 *
 * The plugin detail page reads and changes the plugin on its node's agent
 * only: with no reachable agent it says not found, a removal goes to the
 * agent, and the node's stop reason is shown when it has one.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextIntlClientProvider } from "next-intl";
import { render, screen, fireEvent, act } from "@testing-library/react";

import messages from "../../../../../locales/en.json";
import type { PluginAgentManifestDetail } from "@/lib/agent/plugin-client-types";
import PluginDetailPage from "../[id]/page";

const toast = vi.fn();
const push = vi.fn();
const agentRemove = vi.fn(async (_id: string) => undefined);
const node = { attached: true };
const detail: { current: PluginAgentManifestDetail } = { current: makeDetail(null) };

function makeDetail(failureReason: string | null): PluginAgentManifestDetail {
  return {
    install: {
      plugin_id: "com.example.thermal",
      version: "1.0.0",
      source: "registry",
      source_uri: null,
      signer_id: null,
      manifest_hash: "abcdef0123456789abcdef",
      status: "enabled",
      revocation_pending: false,
      failure_reason: failureReason,
      installed_at: 0,
      enabled_at: null,
      permissions: {},
    },
    manifest: {
      id: "com.example.thermal",
      version: "1.0.0",
      name: "Thermal",
      risk: "low",
      halves: ["agent"],
      permissions: [],
    },
  } as unknown as PluginAgentManifestDetail;
}

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "com.example.thermal" }),
  useSearchParams: () => new URLSearchParams("device=dev-1"),
  useRouter: () => ({ push }),
}));
vi.mock("@/components/command/settings/use-node-direct-agent", () => ({
  useNodeDirectAgent: () =>
    node.attached ? { agentUrl: "http://192.168.1.50:8080", apiKey: "k", client: null } : null,
}));
vi.mock("@/lib/agent/plugin-client", () => ({
  PluginAgentClient: class {
    get = async () => detail.current;
    remove = agentRemove;
  },
}));
vi.mock("@/components/plugins/PluginSettingsSections", () => ({
  PluginSettingsSections: () => null,
}));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast }) }));

async function renderPage() {
  await act(async () => {
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <PluginDetailPage />
      </NextIntlClientProvider>,
    );
  });
}

beforeEach(() => {
  toast.mockReset();
  push.mockReset();
  agentRemove.mockClear();
  node.attached = true;
  detail.current = makeDetail(null);
});

describe("PluginDetailPage", () => {
  it("shows not found with the back link when no agent is reachable", async () => {
    node.attached = false;
    await renderPage();
    expect(screen.queryByText(messages.plugins.detail.loading)).toBeNull();
    expect(screen.getByText(messages.plugins.detail.notFound)).toBeTruthy();
  });

  it("removes the plugin on the node's agent", async () => {
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    const buttons = screen.getAllByRole("button", { name: "Remove" });
    await act(async () => {
      fireEvent.click(buttons[buttons.length - 1]);
    });
    expect(agentRemove).toHaveBeenCalledWith("com.example.thermal");
    expect(push).toHaveBeenCalledWith("/config/plugins");
  });

  it("shows the reason the node stopped the plugin", async () => {
    detail.current = makeDetail("tampered: agent/x.py digest mismatch");
    await renderPage();
    expect(screen.getByText(messages.plugins.detail.field.failureReason)).toBeTruthy();
    expect(screen.getByText("tampered: agent/x.py digest mismatch")).toBeTruthy();
  });

  it("shows no reason row for a plugin that has not failed", async () => {
    await renderPage();
    expect(screen.getByText("Thermal")).toBeTruthy();
    expect(screen.queryByText(messages.plugins.detail.field.failureReason)).toBeNull();
  });
});

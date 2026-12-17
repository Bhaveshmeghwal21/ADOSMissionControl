/**
 * Tests for the core Settings pages (Advanced) and the Cloudflare tunnel half
 * of the Remote access page.
 *
 * The Advanced page renders the board override read-only: it is file-sourced
 * (`/etc/ados/board_override`, injected onto GET only) and is not a writable
 * Pydantic config field, so the agent rejects a PUT to `agent.board_override`
 * with "Key not found". The page must therefore never present it as an
 * editable control that silently fails every write.
 *
 * @license GPL-3.0-only
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithIntl } from "../helpers/intl-wrapper";

import { AdvancedPage } from "@/components/command/settings/CorePages";
import { RemoteAccessPage } from "@/components/command/settings/remote-access/RemoteAccessPage";
import { useAgentConnectionStore } from "@/stores/agent-connection";

const initialConnection = useAgentConnectionStore.getState();
afterEach(() => {
  useAgentConnectionStore.setState(initialConnection, true);
});

describe("AdvancedPage board override", () => {
  it("renders the forced board slug read-only, not in an editable input", () => {
    renderWithIntl(
      <AdvancedPage
        config={{
          logging: { level: "info" },
          agent: { board_override: "rock-5c-lite" },
        }}
        readOnly={false}
        setValue={vi.fn(async () => {})}
      />,
    );

    // The slug renders as a value the operator can read.
    expect(screen.getByText("rock-5c-lite")).toBeTruthy();
    // ...but never inside an editable input (no write control that would be
    // rejected by the agent as "Key not found").
    expect(screen.queryByDisplayValue("rock-5c-lite")).toBeNull();
    expect(screen.getByText("Board override")).toBeTruthy();
  });

  it("shows auto-detect when no board override is set", () => {
    renderWithIntl(
      <AdvancedPage
        config={{ logging: { level: "info" }, agent: { board_override: "" } }}
        readOnly={false}
        setValue={vi.fn(async () => {})}
      />,
    );

    expect(screen.getByText("Auto-detect")).toBeTruthy();
  });
});

function renderRemote(
  config: Record<string, unknown>,
  setValue: (key: string, value: string) => Promise<void> = async () => {},
) {
  renderWithIntl(
    <RemoteAccessPage
      nodeDeviceId="node-1"
      config={config}
      readOnly={false}
      setValue={setValue}
    />,
  );
}

describe("Remote access page, Cloudflare tunnel", () => {
  it("turns the tunnel off only after a confirmation, through the node's config", async () => {
    const setValue = vi.fn(async () => {});
    renderRemote(
      { remote_access: { provider: "cloudflare", cloudflare: { enabled: true } } },
      setValue,
    );
    fireEvent.click(screen.getByRole("switch", { name: "Cloudflare tunnel active" }));
    // Taking the node off the internet can cut a session that reaches it
    // through the tunnel, so nothing is written before the operator confirms.
    expect(setValue).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Turn off" }));
    await waitFor(() =>
      expect(setValue).toHaveBeenCalledWith(
        "remote_access.cloudflare.enabled",
        "false",
      ),
    );
  });

  it("says the tunnel state is not measured without a connection to the node", () => {
    renderRemote({
      remote_access: { provider: "cloudflare", cloudflare: { enabled: true } },
    });
    expect(screen.getByText("Not measured")).toBeTruthy();
  });

  it("reports the node's own tunnel service state", async () => {
    useAgentConnectionStore.setState({
      agentUrl: "http://node.local:8080",
      nodeDeviceId: "node-1",
      client: {
        getSetupStatus: vi.fn(async () => ({
          remote_access: {
            provider: "cloudflare",
            enabled: false,
            configured: false,
            status: "running",
            public_urls: [],
            error: "",
          },
        })),
        getTailscaleStatus: vi.fn(() => new Promise(() => {})),
      },
    } as never);
    renderRemote({
      remote_access: { provider: "cloudflare", cloudflare: { enabled: false } },
    });
    await waitFor(() => expect(screen.getByText("Running")).toBeTruthy());
  });

  it("shows the published tunnel endpoints read-only when present", () => {
    renderRemote({
      remote_access: {
        provider: "cloudflare",
        cloudflare: {
          enabled: true,
          setup_url: "https://setup.example.trycloudflare.com",
          api_url: "",
          video_whep_url: "",
          mavlink_ws_url: "",
        },
      },
    });

    expect(screen.getByText("Setup URL")).toBeTruthy();
    expect(
      screen.getByText("https://setup.example.trycloudflare.com"),
    ).toBeTruthy();
    // Endpoints the node has not published stay hidden (not a blank row).
    expect(screen.queryByText("API URL")).toBeNull();
  });
});

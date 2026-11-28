/**
 * @license GPL-3.0-only
 *
 * The Video Link panel when the agent cannot load its config file: the agent
 * omits the radio and encoder blocks and names the fault in `configError`, and
 * the panel shows that text where the values would be.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../../locales/en.json";
import { VideoLinkPanel } from "../VideoLinkPanel";

const config = vi.hoisted(() => ({ value: null as unknown }));

const client = {
  getVideoConfig: async () => config.value,
  getVideoLatency: async () => null,
  setVideoConfig: async () => null,
};

vi.mock("@/lib/utils", async (orig) => ({
  ...(await orig<typeof import("@/lib/utils")>()),
  isDemoMode: () => true,
}));
vi.mock("@/stores/agent-connection-store", () => ({
  useAgentConnectionStore: (sel: (s: unknown) => unknown) =>
    sel({ agentUrl: null, apiKey: null, client }),
}));

afterEach(() => {
  cleanup();
  config.value = null;
});

describe("VideoLinkPanel config error", () => {
  it("shows the agent's configError instead of radio and encoder values", async () => {
    config.value = {
      configError: 'config slice "/video/wfb" field "channel": invalid type',
      adaptive: {},
      hopping: null,
      link: { channel: null },
    };
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <VideoLinkPanel />
      </NextIntlClientProvider>,
    );
    await screen.findByText("Config file error");
    expect(
      screen.getByText('config slice "/video/wfb" field "channel": invalid type'),
    ).toBeTruthy();
    expect(screen.queryByText("Radio FEC")).toBeNull();
    expect(screen.queryByText("Encoder")).toBeNull();
  });
});

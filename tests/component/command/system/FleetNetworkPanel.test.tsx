/**
 * FleetNetworkPanel renders no peer roster when the agent reports none.
 *
 * @license GPL-3.0-only
 */

import { describe, it, expect, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithIntl } from "../../../helpers/intl-wrapper";

vi.mock("@/stores/agent-connection", () => ({
  useAgentConnectionStore: (sel: (s: unknown) => unknown) =>
    sel({ connected: false }),
}));

vi.mock("@/stores/fleet-network-store", () => ({
  useFleetNetworkStore: (sel: (s: unknown) => unknown) =>
    sel({
      peers: [],
      fetchPeers: vi.fn(),
    }),
}));

vi.mock("@/components/command/system/shared", () => ({
  CollapsibleSection: ({ children, title }: { children: React.ReactNode; title: string }) => (
    <section data-testid="collapsible" data-title={title}>
      {children}
    </section>
  ),
}));

import { FleetNetworkPanel } from "@/components/command/system/FleetNetworkPanel";

describe("FleetNetworkPanel", () => {
  it("renders no peer roster when the agent reports no peers", () => {
    renderWithIntl(<FleetNetworkPanel />);
    expect(screen.queryByText("ADOS Peers")).toBeNull();
  });
});

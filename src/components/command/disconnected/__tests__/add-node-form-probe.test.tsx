/**
 * @license GPL-3.0-only
 *
 * The Add-a-node field is never left disabled by an aborted probe. Served from
 * this computer, the form probes the local agent on mount; React's development
 * double mount aborts that probe, and the remount must probe again and clear
 * "Probing" when it settles.
 */

import { StrictMode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";

import messages from "../../../../../locales/en.json";
import type { ProbeResult } from "@/lib/agent/local-pair-client";

interface PendingProbe {
  host: string;
  signal: AbortSignal | undefined;
  resolve: (r: ProbeResult) => void;
  reject: (e: unknown) => void;
}

const probes: PendingProbe[] = [];

vi.mock("@/lib/agent/local-pair-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/agent/local-pair-client")>();
  return {
    ...actual,
    // Settles when the test says so, and rejects the moment its signal aborts,
    // as fetch does.
    probeAgent: (host: string, signal?: AbortSignal) => {
      const { promise, resolve, reject } = Promise.withResolvers<ProbeResult>();
      probes.push({ host, signal, resolve, reject });
      signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
      return promise;
    },
  };
});
vi.mock("convex/react", () => ({ useMutation: () => async () => ({}) }));
vi.mock("@/hooks/use-discovered-agents", () => ({ useDiscoveredAgents: () => {} }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("../ProbeResultCard", () => ({
  ProbeResultCard: ({ probe }: { probe: ProbeResult }) => <div data-testid="probe-card">{probe.name}</div>,
}));

import { AddNodeForm, LOCAL_GROUND_STATION_URL, shouldAutoProbeLocal } from "../AddNodeForm";

const t = messages.command.addNode;

/** StrictMode must be the root: under an outer provider React skips the
 * development double mount this file is about. */
function renderForm() {
  return render(
    <StrictMode>
      <NextIntlClientProvider locale="en" messages={messages}>
        <AddNodeForm />
      </NextIntlClientProvider>
    </StrictMode>,
  );
}

const probeResult = {
  deviceId: "dev-local",
  name: "Local agent",
  version: "1.0.0",
  board: "unknown",
  paired: false,
  radioPaired: false,
  radioPeerDeviceId: null,
  mdnsHost: "local.local",
  profile: "drone",
  role: null,
  hostname: LOCAL_GROUND_STATION_URL,
} as ProbeResult;

describe("AddNodeForm auto-probe", () => {
  afterEach(() => {
    cleanup();
    probes.length = 0;
  });

  it("probes again after the double mount aborts the first probe, and shows the result", async () => {
    expect(shouldAutoProbeLocal()).toBe(true);
    renderForm();
    await waitFor(() => expect(probes).toHaveLength(2));
    expect(probes[0].signal?.aborted).toBe(true);
    expect(probes[1].signal?.aborted).toBe(false);
    expect(probes[1].host).toBe(LOCAL_GROUND_STATION_URL);

    await act(async () => probes[1].resolve(probeResult));
    expect(await screen.findByTestId("probe-card")).toHaveTextContent("Local agent");
  });

  it("clears Probing and re-enables the field when the remounted probe fails", async () => {
    renderForm();
    await waitFor(() => expect(probes).toHaveLength(2));
    expect(screen.getByRole("textbox")).toBeDisabled();

    await act(async () => probes[1].reject(new Error("unreachable")));
    await waitFor(() => expect(screen.getByRole("textbox")).toBeEnabled());
    expect(screen.queryByText(t.probingButton)).toBeNull();
    expect(screen.getByRole("alert")).toHaveTextContent("unreachable");
  });
});

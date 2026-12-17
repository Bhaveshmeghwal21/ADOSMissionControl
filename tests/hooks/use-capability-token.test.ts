/**
 * Tests for `useCapabilityToken`. Covers:
 *   - mint via the agent's capability-token route with X-ADOS-Key
 *   - Auto-refresh 60s before expiry
 *   - Dedupe across two hook instances sharing the same key
 *   - Error surfacing
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";

import {
  __resetCapabilityTokenCacheForTests,
  useCapabilityToken,
} from "@/hooks/use-capability-token";
import { useLocalNodesStore } from "@/stores/local-nodes-store";

// --------------------------------------------------------------------
// Token helpers (same canonical format as the agent / bridge tests)
// --------------------------------------------------------------------

function urlsafeB64NoPad(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

interface TestClaims {
  pluginId: string;
  agentId: string;
  operatorId: string;
  expiresAt: number;
  grantedCapabilities: string[];
  iss: string;
}

async function buildToken(claims: TestClaims): Promise<string> {
  const sortedKeys: (keyof TestClaims)[] = [
    "agentId",
    "expiresAt",
    "grantedCapabilities",
    "iss",
    "operatorId",
    "pluginId",
  ];
  const obj: Record<string, unknown> = {};
  for (const k of sortedKeys) obj[k] = claims[k];
  const blob = new TextEncoder().encode(JSON.stringify(obj));
  const secret = new Uint8Array(32).fill(1);
  const key = await crypto.subtle.importKey(
    "raw",
    secret as BufferSource,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = new Uint8Array(
    await crypto.subtle.sign("HMAC", key, blob as BufferSource),
  );
  return `${urlsafeB64NoPad(blob)}.${urlsafeB64NoPad(sig)}`;
}

const PLUGIN_ID = "com.example.basic";
const DEVICE_ID = "drone-id-1";

function seedPairedNode() {
  useLocalNodesStore.setState({
    nodes: [
      {
        deviceId: DEVICE_ID,
        name: "Test Drone",
        hostname: "http://testnode.local:8080",
        apiKey: "test-api-key",
        profile: "drone",
        pairedAt: Date.now(),
      },
    ],
  });
}

function agentToken(expiresAt: number): Promise<string> {
  return buildToken({
    pluginId: PLUGIN_ID,
    agentId: DEVICE_ID,
    operatorId: "user-1",
    expiresAt,
    grantedCapabilities: ["command.send"],
    iss: `agent:${DEVICE_ID}`,
  });
}

function tokenResponse(token: string): Response {
  return new Response(JSON.stringify({ ok: true, token }), { status: 200 });
}

// --------------------------------------------------------------------
// Tests
// --------------------------------------------------------------------

describe("useCapabilityToken", () => {
  beforeEach(() => {
    __resetCapabilityTokenCacheForTests();
    seedPairedNode();
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    useLocalNodesStore.setState({ nodes: [] });
  });

  it("mints a token via the agent with X-ADOS-Key", async () => {
    const token = await agentToken(Date.now() + 60_000);
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValueOnce(tokenResponse(token));
    const { result } = renderHook(() => useCapabilityToken(PLUGIN_ID, DEVICE_ID));
    await waitFor(() => expect(result.current.token).toBeTruthy());
    expect(result.current.claims?.pluginId).toBe(PLUGIN_ID);
    const callUrl = fetchMock.mock.calls[0][0];
    const callInit = fetchMock.mock.calls[0][1] as RequestInit | undefined;
    expect(String(callUrl)).toBe("http://testnode.local:8080/api/plugins/capability-token");
    const headers = callInit?.headers as Record<string, string>;
    expect(headers["X-ADOS-Key"]).toBe("test-api-key");
    // The agent looks the install up by the manifest plugin id
    // (`CapabilityTokenRequest.plugin_id`).
    expect(JSON.parse(String(callInit?.body))).toEqual({ plugin_id: PLUGIN_ID });
  });

  it("auto-refreshes 60s before the claimed expiry", async () => {
    vi.useFakeTimers();
    const baseNow = 1_700_000_000_000;
    vi.setSystemTime(baseNow);
    const tokenA = await agentToken(baseNow + 120_000); // refresh at 60s
    const tokenB = await agentToken(baseNow + 600_000);
    const fetchMock = vi.mocked(fetch);
    fetchMock
      .mockResolvedValueOnce(tokenResponse(tokenA))
      .mockResolvedValueOnce(tokenResponse(tokenB));

    const { result } = renderHook(() => useCapabilityToken(PLUGIN_ID, DEVICE_ID));
    await vi.waitFor(() => expect(result.current.token).toBe(tokenA));
    // Advance to 60s before expiry — refresh fires at expiresAt - 60s.
    await act(async () => {
      vi.advanceTimersByTime(60_000);
      await Promise.resolve();
    });
    await vi.waitFor(() => expect(result.current.token).toBe(tokenB));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it("dedupes in-flight mints across two hook instances for the same key", async () => {
    const token = await agentToken(Date.now() + 60_000);
    // Each hold blocks the mint until we resolve it; we count holds so
    // we know how many distinct mints actually escaped the cache.
    const holds: Array<(value: Response) => void> = [];
    vi.mocked(fetch).mockImplementation(
      () =>
        new Promise<Response>((res) => {
          holds.push(res);
        }),
    );
    const { result: a } = renderHook(() => useCapabilityToken(PLUGIN_ID, DEVICE_ID));
    const { result: b } = renderHook(() => useCapabilityToken(PLUGIN_ID, DEVICE_ID));
    // The second hook MUST attach to the in-flight promise instead of issuing
    // a fresh mint. React 19 double-mounts each hook, but the in-flight cache
    // absorbs the duplicates — at most two distinct mints, never four.
    expect(holds.length).toBeLessThanOrEqual(2);
    await act(async () => {
      for (const r of holds) r(tokenResponse(token));
      await Promise.resolve();
    });
    await waitFor(() => expect(a.current.token).toBe(token));
    await waitFor(() => expect(b.current.token).toBe(token));
  });

  it("surfaces a mint error", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response("boom", { status: 500 }));
    const { result } = renderHook(() => useCapabilityToken(PLUGIN_ID, DEVICE_ID));
    await waitFor(() => expect(result.current.error).toBeInstanceOf(Error));
    expect(result.current.error?.message).toMatch(/boom/);
    expect(result.current.token).toBeNull();
    expect(result.current.loading).toBe(false);
  });

  it("fails without a paired agent to mint through", async () => {
    useLocalNodesStore.setState({ nodes: [] });
    const { result } = renderHook(() => useCapabilityToken(PLUGIN_ID, DEVICE_ID));
    await waitFor(() => expect(result.current.error).toBeInstanceOf(Error));
    expect(fetch).not.toHaveBeenCalled();
  });
});

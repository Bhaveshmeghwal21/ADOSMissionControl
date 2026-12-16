/**
 * @license GPL-3.0-only
 *
 * A capability token authorises one plugin on one drone. When the hook's key
 * moves to another drone, the previous drone's token must disappear at once,
 * and a mint for it that is still in flight must never land as this key's
 * token.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, renderHook } from "@testing-library/react";

import {
  __resetCapabilityTokenCacheForTests,
  useCapabilityToken,
} from "../use-capability-token";
import { useLocalNodesStore } from "@/stores/local-nodes-store";

function urlsafe(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function tokenFor(agentId: string): string {
  const claims = {
    agentId,
    expiresAt: Date.now() + 600_000,
    grantedCapabilities: ["command.send"],
    iss: `agent:${agentId}`,
    operatorId: "user-1",
    pluginId: "com.example.basic",
  };
  const blob = new TextEncoder().encode(JSON.stringify(claims));
  return `${urlsafe(blob)}.${urlsafe(new Uint8Array(32).fill(1))}`;
}

/** The agent mint for `deviceId`, resolved from the request URL. */
const mint = vi.fn<(deviceId: string) => Promise<string>>();

function node(deviceId: string, octet: number) {
  return {
    deviceId,
    name: deviceId,
    hostname: `http://192.168.1.${octet}:8080`,
    apiKey: `key-${deviceId}`,
    profile: "drone" as const,
    pairedAt: 0,
  };
}

beforeEach(() => {
  __resetCapabilityTokenCacheForTests();
  mint.mockReset();
  useLocalNodesStore.setState({ nodes: [node("drone-a", 51), node("drone-b", 52)] });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const deviceId = String(input).includes("192.168.1.51") ? "drone-a" : "drone-b";
      return new Response(JSON.stringify({ token: await mint(deviceId) }), { status: 200 });
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  useLocalNodesStore.setState({ nodes: [] });
});

describe("useCapabilityToken across a key change", () => {
  it("never shows a token minted for the previous drone", async () => {
    const mintA = Promise.withResolvers<string>();
    const mintB = Promise.withResolvers<string>();
    mint.mockImplementation((deviceId) => (deviceId === "drone-a" ? mintA.promise : mintB.promise));

    const { result, rerender } = renderHook(
      ({ deviceId }: { deviceId: string }) =>
        useCapabilityToken("com.example.basic", deviceId),
      { initialProps: { deviceId: "drone-a" } },
    );

    rerender({ deviceId: "drone-b" });
    await act(async () => {
      mintB.resolve(tokenFor("drone-b"));
    });
    expect(result.current.claims?.agentId).toBe("drone-b");

    await act(async () => {
      mintA.resolve(tokenFor("drone-a"));
    });
    expect(result.current.claims?.agentId).toBe("drone-b");
  });

  it("drops the previous drone's token while the new one is minting", async () => {
    mint.mockImplementation(async (deviceId) =>
      deviceId === "drone-a" ? tokenFor("drone-a") : Promise.withResolvers<string>().promise,
    );
    const { result, rerender } = renderHook(
      ({ deviceId }: { deviceId: string }) =>
        useCapabilityToken("com.example.basic", deviceId),
      { initialProps: { deviceId: "drone-a" } },
    );
    await act(async () => {});
    expect(result.current.claims?.agentId).toBe("drone-a");

    rerender({ deviceId: "drone-b" });

    expect(result.current.token).toBeNull();
    expect(result.current.loading).toBe(true);
  });
});

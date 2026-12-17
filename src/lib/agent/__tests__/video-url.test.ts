/**
 * @module agent/video-url.test
 * @description Regression for relative same-origin video URL resolution. The
 * agent advertises a RELATIVE WHEP path (`/whep`, `/whep?camera=<id>`) served
 * by its own control front — the same origin this GCS reaches `/api/*`
 * against. Consumers must resolve those against the node's stored base, keep
 * an absolute URL (demo fixtures, a manual override) untouched, and never
 * rebuild a URL when nothing is advertised.
 *
 * There is no HLS resolver any more: the agent also advertises a playlist,
 * for its own on-box cockpit, and nothing in THIS app can play one.
 * @license GPL-3.0-only
 */

import { beforeEach, describe, it, expect } from "vitest";
import { resolveAgentVideoUrl, resolveMediaPath } from "../video-url";
import type { CommandNodeStatus } from "@/stores/command-fleet-store";
import { useLocalNodesStore, type LocalNode } from "@/stores/local-nodes-store";

function status(over: Partial<CommandNodeStatus> = {}): CommandNodeStatus {
  return { deviceId: "drone-a", videoState: "running", updatedAt: 0, ...over };
}

function pairNode(over: Partial<LocalNode>): void {
  useLocalNodesStore.setState({
    nodes: [
      {
        deviceId: "drone-a",
        name: "Drone A",
        hostname: "http://192.168.1.50:8080",
        apiKey: "k",
        profile: "drone",
        pairedAt: 0,
        ...over,
      },
    ],
  });
}

beforeEach(() => {
  pairNode({});
});

describe("resolveMediaPath", () => {
  it("prefixes a relative path with the base", () => {
    expect(resolveMediaPath("/whep", "http://192.168.1.50:8080")).toBe(
      "http://192.168.1.50:8080/whep",
    );
  });

  it("keeps an absolute URL untouched", () => {
    expect(
      resolveMediaPath("http://drone.local:8889/main/whep", "http://192.168.1.50:8080"),
    ).toBe("http://drone.local:8889/main/whep");
  });

  it("returns null for empty input or a relative path with no base", () => {
    expect(resolveMediaPath(null, "http://x:8080")).toBeNull();
    expect(resolveMediaPath(undefined, "http://x:8080")).toBeNull();
    expect(resolveMediaPath("/whep", null)).toBeNull();
    expect(resolveMediaPath("", "http://x:8080")).toBeNull();
  });
});

describe("resolveAgentVideoUrl (WHEP)", () => {
  it("resolves a relative /whep against the node's stored base", () => {
    expect(resolveAgentVideoUrl(status({ videoWhepUrl: "/whep", lastIp: "10.9.9.9" }))).toBe(
      "http://192.168.1.50:8080/whep",
    );
  });

  it("resolves against a Tailscale HTTPS base", () => {
    pairNode({ hostname: "https://drone-1.example-tailnet.ts.net" });
    expect(resolveAgentVideoUrl(status({ videoWhepUrl: "/whep" }))).toBe(
      "https://drone-1.example-tailnet.ts.net/whep",
    );
  });

  it("swaps a .local base for the reported IPv4", () => {
    pairNode({ hostname: "http://drone-a.local:8080" });
    expect(resolveAgentVideoUrl(status({ videoWhepUrl: "/whep", lastIp: "192.168.1.77" }))).toBe(
      "http://192.168.1.77:8080/whep",
    );
  });

  it("returns null for a relative path when the node is not paired here", () => {
    useLocalNodesStore.setState({ nodes: [] });
    expect(resolveAgentVideoUrl(status({ videoWhepUrl: "/whep", lastIp: "192.168.1.50" }))).toBeNull();
  });

  it("keeps an absolute advertised URL untouched", () => {
    expect(
      resolveAgentVideoUrl(
        status({
          videoWhepUrl: "https://relay.example.com/whep/abc",
          lastIp: "192.168.1.50",
        }),
      ),
    ).toBe("https://relay.example.com/whep/abc");
  });

  it("never rebuilds a mediamtx URL when nothing is advertised", () => {
    // mediamtx's own WHEP port is loopback-only on the node.
    expect(resolveAgentVideoUrl(status({ lastIp: "192.168.1.50" }))).toBeNull();
  });

  it("returns null when the node is not streaming", () => {
    expect(
      resolveAgentVideoUrl(status({ videoState: "stopped", videoWhepUrl: "/whep" })),
    ).toBeNull();
  });

  it("resolves a per-camera WHEP query path", () => {
    expect(resolveAgentVideoUrl(status({ videoWhepUrl: "/whep?camera=ir" }))).toBe(
      "http://192.168.1.50:8080/whep?camera=ir",
    );
  });
});

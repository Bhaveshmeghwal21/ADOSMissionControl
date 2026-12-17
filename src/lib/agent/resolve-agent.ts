"use client";

/**
 * Resolve the LAN-paired agent (base URL + pairing key) for a drone, read
 * imperatively at call time.
 *
 * `resolveLocalAgentForDrone` reads `local-nodes-store` only (node and relay
 * lanes). `resolveLanAgent` is the one reach policy for every plugin wire
 * call. Both return null when the drone has no LAN reach; callers surface
 * that honestly rather than acting on the wrong agent.
 *
 * @module agent/resolve-agent
 * @license GPL-3.0-only
 */

import { useLiveBaseStore, useLocalNodesStore } from "@/stores/local-nodes-store";
import { connectionCandidates, targetRoute } from "@/lib/nodes/target-reach";

/** A resolved LAN agent target. */
export interface ResolvedLocalAgent {
  /** Base URL of the agent (no trailing slash handling needed; clients trim). */
  agentUrl: string;
  /** Pairing key for that agent. */
  apiKey: string;
}

/** The base this page should use for a node: the one its agent connection
 * last came up on while this page can still reach it, else the first of its
 * connection candidates (LAN then Tailscale on a plain page; Tailscale HTTPS
 * on a secure one). Null when the page reaches none. */
function directBase(
  deviceId: string,
  node: { hostname: string; tailnetUrl?: string },
): string | null {
  const live = useLiveBaseStore.getState().base[deviceId];
  if (live && (live === node.tailnetUrl || live === node.hostname) && targetRoute(live) !== "blocked") {
    return live;
  }
  return connectionCandidates(node)[0] ?? null;
}

/** Resolve the LAN agent for `droneId`, or null when it is not LAN-paired.
 * The URL is the base this page reaches direct (see {@link directBase}), else
 * the stored hostname for a proxy hop. */
export function resolveLocalAgentForDrone(
  droneId: string,
): ResolvedLocalAgent | null {
  const node = useLocalNodesStore
    .getState()
    .nodes.find((n) => n.deviceId === droneId);
  if (!node?.hostname || !node?.apiKey) return null;
  return { agentUrl: directBase(droneId, node) ?? node.hostname, apiKey: node.apiKey };
}

/** The base URL this page reaches the paired node `deviceId` at directly, or
 * null when it has none. Decided by the target: on an http page / the desktop
 * app the LAN hostname first, then the Tailscale address; on an https page
 * only a base the browser can fetch (the Tailscale HTTPS address, an https or
 * loopback hostname, or a Local Network Access target in Chromium). */
export function resolveLanAgentUrl(deviceId: string): string | null {
  const node = useLocalNodesStore
    .getState()
    .nodes.find((n) => n.deviceId === deviceId);
  const hostname = resolvePairedAgentUrl(deviceId);
  if (!node || !hostname) return null;
  return directBase(deviceId, { hostname, tailnetUrl: node.tailnetUrl });
}

/** The paired node's stored LAN agent URL from its pairing record, whatever
 * the page origin. A plain-HTTP URL a secure page cannot fetch direct goes
 * through a same-origin proxy (`/api/lan-pair/*`). */
export function resolvePairedAgentUrl(deviceId: string): string | null {
  // local-nodes-store is the pairing truth source; it stores ipv4 alongside
  // mdnsHost so non-mDNS browsers still resolve.
  const localNode = useLocalNodesStore
    .getState()
    .nodes.find((n) => n.deviceId === deviceId);
  if (localNode) {
    // hostname is already normalised to include scheme + port.
    if (localNode.hostname) return localNode.hostname;
    const host = localNode.mdnsHost || localNode.ipv4;
    if (host) return `http://${host}:8080`;
  }
  return null;
}

/** Look up the paired API key for direct LAN HTTP calls from the
 * browser-local pairing record. */
export function resolvePairedApiKey(deviceId: string): string | null {
  const localNode = useLocalNodesStore
    .getState()
    .nodes.find((n) => n.deviceId === deviceId);
  return localNode?.apiKey || null;
}

/**
 * Resolve the LAN agent a plugin wire call (install, capability-token mint,
 * config write, plugin client, vision designate) reaches for `deviceId`. Built
 * on the two LAN resolvers above.
 * Null when this page has no direct base for the node (see
 * `resolveLanAgentUrl`) or when no pairing key is known.
 */
export function resolveLanAgent(deviceId: string): ResolvedLocalAgent | null {
  const agentUrl = resolveLanAgentUrl(deviceId);
  const apiKey = resolvePairedApiKey(deviceId);
  if (!agentUrl || !apiKey) return null;
  return { agentUrl, apiKey };
}

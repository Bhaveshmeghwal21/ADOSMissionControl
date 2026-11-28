/**
 * @module use-install-signers
 * @description The signer-key resolver one install dialog session verifies
 * archives with: first-party keys, then the keys enrolled on the install
 * target's node. A GCS-only install with no target drone trusts the union of
 * signers enrolled on every node currently connected.
 *
 * The node is reached the same way the install transport reaches it: its own
 * LAN agent first, else its ground station's relay. Each node's list is read
 * at most once per dialog session, and only when a non-first-party signer
 * needs it.
 *
 * @license GPL-3.0-only
 */

import { useMemo } from "react";

import type { SignerKeyResolver } from "@/lib/plugins/archive-signature";
import {
  createSignerResolver,
  loadNodeSigners,
  type NodeSigner,
} from "@/lib/plugins/node-signers";
import type { RequestContext } from "@/lib/agent/agent-client/transport";
import { useNodeRegistryStore } from "@/stores/node-registry";

import { resolveLanTarget, resolveRelayTarget } from "../transports/resolve-lan-url";

/** How the install transport reaches `deviceId`'s agent, or null. */
function reachNode(deviceId: string): RequestContext | null {
  const lan = resolveLanTarget(deviceId);
  if (lan) return { baseUrl: lan.url, apiKey: lan.apiKey };
  const relay = resolveRelayTarget(deviceId);
  return relay ? { baseUrl: relay.url, apiKey: relay.apiKey, relay: true } : null;
}

/** Every node with live presence this browser can reach. */
function connectedNodeContexts(): RequestContext[] {
  const out: RequestContext[] = [];
  for (const entry of Object.values(useNodeRegistryStore.getState().nodes)) {
    if (entry.presence.sources.length === 0) continue;
    const ctx = reachNode(entry.presence.deviceId);
    if (ctx) out.push(ctx);
  }
  return out;
}

/**
 * Build the resolver for one dialog session. `targetDeviceId` is the drone the
 * install lands on, or null for a GCS-only install. Contexts are read when a
 * node signer is first needed, and read again after a failed lookup, so a
 * node that connects after the dialog opens counts on retry.
 */
export function createInstallSignerResolver(
  targetDeviceId: string | null,
): SignerKeyResolver {
  let loader: (() => Promise<NodeSigner[]>) | null = null;
  return createSignerResolver(async () => {
    const current = (loader ??= loadNodeSigners(
      targetDeviceId === null
        ? connectedNodeContexts()
        : [reachNode(targetDeviceId)].filter((c): c is RequestContext => c !== null),
    ));
    try {
      return await current();
    } catch (err) {
      if (loader === current) loader = null;
      throw err;
    }
  });
}

/** The dialog-lifetime resolver; a new one each time the dialog opens. */
export function useInstallSignerResolver(
  open: boolean,
  targetDeviceId: string | null,
): SignerKeyResolver {
  // `open` is a dependency on purpose: reopening the dialog starts a new
  // session with a fresh cache.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => createInstallSignerResolver(targetDeviceId), [open, targetDeviceId]);
}

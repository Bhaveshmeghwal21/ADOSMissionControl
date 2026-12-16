/**
 * @module agent/video-url
 * @description Resolve the reachable WHEP URL for a node's primary video feed
 * from its {@link CommandNodeStatus}. Shared so the fleet grid and the
 * transitive funneled-feed re-registration build the identical URL.
 *
 * The agent advertises a relative WHEP path served by its own control front,
 * which resolves against the node's stored base (its LAN host or its
 * Tailscale HTTPS address, whichever this page reaches). mediamtx's own WHEP
 * port is loopback-only on the node, so nothing is rebuilt against it.
 * @license GPL-3.0-only
 */

import type { CommandNodeStatus } from "@/stores/command-fleet-store";
import { resolveLanAgentUrl } from "@/lib/agent/resolve-agent";

/** The agent's control front that a relative WHEP path resolves against: the
 * node's stored base as this page reaches it (`resolveLanAgentUrl`), the same
 * origin as its `/api/*` calls. An `https:` Tailscale base plays from any
 * page; a plain-HTTP LAN base plays where the page may reach it. A `.local`
 * base is swapped for the IPv4 the node reported (`lastIp`), because a browser
 * resolving `.local` tries IPv6 first and stalls the WHEP dial. `null` when
 * this page has no base for the node. */
export function agentMediaBase(deviceId: string, lastIp: string | undefined): string | null {
  const base = resolveLanAgentUrl(deviceId);
  if (!base) return null;
  try {
    const u = new URL(base);
    if (lastIp && u.protocol === "http:" && u.hostname.replace(/\.$/, "").endsWith(".local")) {
      u.hostname = lastIp;
    }
    return u.toString().replace(/\/+$/, "");
  } catch {
    return null;
  }
}

/** Resolve a WHEP path into a playable URL. A RELATIVE path (starts with
 * `/`), the only form the agent advertises, is prefixed with the agent base
 * to become an absolute same-origin URL. An already-absolute URL (the demo
 * fixtures, a manual override) is left untouched. Returns `null` when
 * nothing is advertised or a relative path has no base to resolve against. */
export function resolveMediaPath(
  path: string | null | undefined,
  base: string | null,
): string | null {
  if (!path) return null;
  if (path.startsWith("/")) return base ? `${base}${path}` : null;
  return path;
}

/**
 * The playable WHEP URL for a node's primary (`/main`) feed, or `null` when
 * the node is not streaming.
 *
 * WHEP only. This used to be a two-field `resolveAgentVideoUrls` that also
 * resolved the agent's HLS playlist and described it as "the remote fallback".
 * Nothing in this app can play a playlist — no hls.js, no `MediaSource` for
 * one, no `.m3u8` ever assigned to a `<video>` — so the second field was a
 * resolved URL with no consumer that read, to anyone maintaining this, as a
 * fallback that existed. HLS also sits 2-6 s behind live, which a piloting
 * surface cannot present as current, and the relay case it would cover is
 * already served over WHEP by a ground station's funneled feed.
 */
export function resolveAgentVideoUrl(
  status: CommandNodeStatus | undefined,
): string | null {
  if (!status || status.videoState !== "running") return null;
  return resolveMediaPath(status.videoWhepUrl, agentMediaBase(status.deviceId, status.lastIp));
}

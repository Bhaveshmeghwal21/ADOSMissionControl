/**
 * @module nodes/share-link
 * @description The "Share node" link: `<origin>/pair#import=<payload>`, where
 * the payload is base64url (no padding) of a small JSON record naming the
 * node and carrying its access key. It rides in the fragment so it never
 * reaches a server. The same format is accepted by the Android app.
 * @license GPL-3.0-only
 */

import type { LocalNode } from "@/stores/local-nodes-store";
import type { ProbeResult } from "@/lib/agent/local-pair/types";
import { normaliseHost } from "@/lib/agent/local-pair/transport";

export interface SharedNode {
  v: 1;
  name: string;
  deviceId: string;
  /** LAN base URL, e.g. `http://192.168.1.50:8080`. */
  host: string;
  /** HTTPS address on the operator's tailnet, when the node publishes one. */
  tailnetUrl?: string;
  apiKey: string;
}

const IMPORT_PREFIX = "import=";

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(data: string): string {
  const b64 = data.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

function nonEmpty(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

/** The share link for a paired node. */
export function buildShareLink(origin: string, node: LocalNode): string {
  const payload: SharedNode = {
    v: 1,
    name: node.name,
    deviceId: node.deviceId,
    host: node.hostname,
    ...(node.tailnetUrl ? { tailnetUrl: node.tailnetUrl } : {}),
    apiKey: node.apiKey,
  };
  return `${origin.replace(/\/+$/, "")}/pair#${IMPORT_PREFIX}${toBase64Url(JSON.stringify(payload))}`;
}

/** Read a share payload out of a URL fragment (`#import=…`, with or without
 * the leading `#`). Null when the fragment carries none or it is malformed. */
export function parseShareFragment(hash: string): SharedNode | null {
  const frag = hash.replace(/^#/, "");
  if (!frag.startsWith(IMPORT_PREFIX)) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(fromBase64Url(frag.slice(IMPORT_PREFIX.length)));
  } catch {
    return null;
  }
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (r.v !== 1 || !nonEmpty(r.deviceId) || !nonEmpty(r.host) || !nonEmpty(r.apiKey)) {
    return null;
  }
  const tailnetUrl = nonEmpty(r.tailnetUrl) ? r.tailnetUrl.trim() : undefined;
  if (tailnetUrl && !/^https:\/\//i.test(tailnetUrl)) return null;
  return {
    v: 1,
    name: nonEmpty(r.name) ? r.name.trim() : r.deviceId.trim(),
    deviceId: r.deviceId.trim(),
    host: r.host.trim(),
    ...(tailnetUrl ? { tailnetUrl } : {}),
    apiKey: r.apiKey.trim(),
  };
}

/** The addresses to try for a shared node, in order. A secure page reaches a
 * plain-HTTP LAN node only in some browsers, so it tries the tailnet address
 * first; elsewhere the LAN address goes first. */
export function shareTargets(shared: SharedNode, pageProtocol: string): string[] {
  const lan = normaliseHost(shared.host);
  const tailnet = shared.tailnetUrl ? normaliseHost(shared.tailnetUrl) : null;
  const lanSecure = lan.startsWith("https:");
  const ordered =
    pageProtocol === "https:" && !lanSecure ? [tailnet, lan] : [lan, tailnet];
  return ordered.filter((t): t is string => !!t);
}

/** The local node record a confirmed share becomes. The LAN address stays the
 * node's `hostname` whichever address answered the probe. */
export function nodeFromShare(shared: SharedNode, probe: ProbeResult): LocalNode {
  return {
    deviceId: shared.deviceId,
    name: shared.name,
    hostname: normaliseHost(shared.host),
    apiKey: shared.apiKey,
    profile: probe.profile,
    role: probe.role ?? null,
    board: probe.board,
    version: probe.version,
    mdnsHost: probe.mdnsHost || undefined,
    ipv4: probe.ipv4,
    pairedAt: Date.now(),
    ...(shared.tailnetUrl ? { tailnetUrl: normaliseHost(shared.tailnetUrl) } : {}),
  };
}

/**
 * @module nodes/target-reach
 * @description How this page may reach a node's base URL, decided by the
 * TARGET's scheme rather than the page's.
 *
 *  - An `https:` target (a node published over Tailscale HTTPS) is fetched
 *    browser-direct from any page.
 *  - A loopback target is fetched direct (exempt from mixed content).
 *  - A plain `http:` target on an `http:` page or the desktop app keeps the
 *    LAN behaviour each caller already has (direct, or the same-origin
 *    `/api/lan-pair/*` proxy).
 *  - A plain `http:` target on an `https:` page is reachable only in a
 *    Chromium browser that supports Local Network Access, and only when the
 *    host is a private IPv4 literal or a `.local` name: the request then
 *    declares `targetAddressSpace: "local"` and the browser asks the operator
 *    once. Anything else is refused with {@link SECURE_PAGE_LAN_MESSAGE}.
 *
 * @license GPL-3.0-only
 */

import { isLoopbackHost } from "./loopback";

export type TargetRoute =
  /** Browser-direct fetch works from this page. */
  | "direct"
  /** Plain-HTTP LAN target on a plain-HTTP page: the caller's LAN path. */
  | "lan"
  /** This page cannot reach the target at all. */
  | "blocked";

/** What a plain-HTTP node says on an https page that cannot reach it. */
export const SECURE_PAGE_LAN_MESSAGE =
  "Plain network connections need the desktop app or Tailscale HTTPS. Publish this node over Tailscale HTTPS and add its address, or use the desktop app.";

/** True when the page is served over https. */
export function isPageSecure(): boolean {
  return typeof window !== "undefined" && window.location.protocol === "https:";
}

/** Whether this browser can declare a Local Network Access target. */
export function supportsLocalNetworkAccess(): boolean {
  return typeof Request !== "undefined" && "targetAddressSpace" in Request.prototype;
}

function parse(base: string): URL | null {
  try {
    return new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(base) ? base : `http://${base}`);
  } catch {
    return null;
  }
}

function ipv4Octets(host: string): number[] | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!m) return null;
  const o = m.slice(1).map(Number);
  return o.every((n) => n <= 255) ? o : null;
}

/** A private IPv4 literal (RFC 1918 or link-local) or a `.local` name: the
 *  hosts a secure page may reach over plain HTTP with Local Network Access. */
export function isLocalNetworkHost(base: string): boolean {
  const u = parse(base);
  if (!u) return false;
  const host = u.hostname.replace(/\.$/, "").toLowerCase();
  if (host.endsWith(".local")) return true;
  const o = ipv4Octets(host);
  if (!o) return false;
  return (
    o[0] === 10 ||
    (o[0] === 172 && o[1] >= 16 && o[1] <= 31) ||
    (o[0] === 192 && o[1] === 168) ||
    (o[0] === 169 && o[1] === 254)
  );
}

/** How this page reaches `base`. `pageSecure` / `lna` default to the live
 *  page and browser; tests pass them explicitly. */
export function targetRoute(
  base: string,
  env: { pageSecure?: boolean; lna?: boolean } = {},
): TargetRoute {
  const u = parse(base);
  if (!u) return "blocked";
  if (u.protocol === "https:") return "direct";
  if (u.protocol !== "http:") return "blocked";
  if (isLoopbackHost(base)) return "direct";
  const pageSecure = env.pageSecure ?? isPageSecure();
  if (!pageSecure) return "lan";
  const lna = env.lna ?? supportsLocalNetworkAccess();
  return lna && isLocalNetworkHost(base) ? "direct" : "blocked";
}

/** How this page reaches a `ws:` / `wss:` URL: the same rules as its
 *  `http:` / `https:` twin (a plain WebSocket to a Local Network Access target
 *  needs no declaration; the browser applies the same permission). */
export function wsTargetRoute(
  wsUrl: string,
  env: { pageSecure?: boolean; lna?: boolean } = {},
): TargetRoute {
  return targetRoute(wsUrl.replace(/^ws(s?):/i, "http$1:"), env);
}

/** True when a browser-direct request to `base` needs the Local Network
 *  Access declaration (plain-HTTP private target from a secure page). */
function needsLocalDeclaration(base: string): boolean {
  const u = parse(base);
  return (
    !!u &&
    u.protocol === "http:" &&
    !isLoopbackHost(base) &&
    isPageSecure() &&
    supportsLocalNetworkAccess() &&
    isLocalNetworkHost(base)
  );
}

/**
 * True when a request to `base` should ride Mission Control's same-origin
 * `/api/lan-pair/*` proxy: a plain-HTTP target this secure page cannot fetch
 * direct. The proxy only answers where the operator runs Mission Control on
 * their own network (local routes on); the hosted site refuses, so the caller
 * degrades instead of failing on mixed content. Every other target (https,
 * loopback, Local Network Access, any target from a plain page) goes direct.
 */
export function viaSameOriginProxy(base: string): boolean {
  return targetRoute(base) === "blocked" && parse(base)?.protocol === "http:";
}

/**
 * `init`, with the address-space declaration a node request needs: loopback
 * for a node on this computer, local for a plain-HTTP LAN node reached from a
 * secure page. Every request the GCS sends to a node goes through this.
 */
export function nodeFetchInit(url: string, init: RequestInit = {}): RequestInit {
  if (isLoopbackHost(url)) return { ...init, targetAddressSpace: "loopback" };
  if (needsLocalDeclaration(url)) return { ...init, targetAddressSpace: "local" };
  return init;
}

/**
 * The base URLs a connect tries, in order (the Tailscale-aware connection
 * order). On a secure page: the https bases (the node's tailnet URL, or its
 * hostname when that is already https), then the hostname only when this page
 * can still reach it direct (loopback, or a Local Network Access target). On a
 * plain page or the desktop app: the LAN hostname first, then the tailnet URL.
 */
export function connectionCandidates(
  node: { hostname: string; tailnetUrl?: string },
  env: { pageSecure?: boolean; lna?: boolean } = {},
): string[] {
  const pageSecure = env.pageSecure ?? isPageSecure();
  const out: string[] = [];
  const push = (b?: string) => {
    if (b && !out.includes(b)) out.push(b);
  };
  if (!pageSecure) {
    push(node.hostname);
    push(node.tailnetUrl);
    return out;
  }
  const isHttps = (b?: string) => !!b && parse(b)?.protocol === "https:";
  if (isHttps(node.tailnetUrl)) push(node.tailnetUrl);
  if (isHttps(node.hostname)) push(node.hostname);
  if (targetRoute(node.hostname, { pageSecure, lna: env.lna }) === "direct") push(node.hostname);
  return out;
}

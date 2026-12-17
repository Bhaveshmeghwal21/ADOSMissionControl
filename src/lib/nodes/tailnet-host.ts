/**
 * @module nodes/tailnet-host
 * @description Whether an agent base URL rides the operator's Tailscale
 * network: a MagicDNS name under `.ts.net`, or an address in the tailnet's
 * IPv4 range (100.64.0.0/10) or IPv6 range (fd7a:115c:a1e0::/48).
 * @license GPL-3.0-only
 */

/** True when `base` (a URL or bare host) is a tailnet address. */
export function isTailnetBase(base: string): boolean {
  let host: string;
  try {
    host = new URL(base.includes("://") ? base : `http://${base}`).hostname.toLowerCase();
  } catch {
    return false;
  }
  if (host.endsWith(".ts.net")) return true;
  const v6 = host.replace(/^\[|\]$/g, "");
  if (v6.startsWith("fd7a:115c:a1e0:")) return true;
  const m = /^100\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/.exec(host);
  return m !== null && Number(m[1]) >= 64 && Number(m[1]) <= 127;
}

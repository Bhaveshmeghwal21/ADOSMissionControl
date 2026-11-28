/**
 * @module api/ground-station/ws-ticket-mint
 * @description Mission Control's WebSocket ticket mint for a paired node. The
 * wire (route, scopes, subprotocol) is the shared `./ws-ticket`; this module
 * picks the credential and the deadline.
 * @license GPL-3.0-only
 */

import { timedFetch } from "@/lib/agent/agent-client/timeout";
import { DASHBOARD_SESSION_HEADER, dashboardSessionFor } from "@/lib/agent/local-pair/dashboard-session";

import { GS_FETCH_TIMEOUT_MS, type RequestContext } from "./request";
import { requestWsTicket, type WsAuthScope } from "./ws-ticket";

/**
 * Exchange the pairing key for a one-shot WS ticket scoped to `scope`.
 *
 * With no pairing key, an operator-LAN browser holding a dashboard PIN
 * session for this node mints with that session instead: an unpaired node
 * admits its WebSocket relays to the operator LAN only with a ticket minted
 * under the PIN. Returns `null` when the context carries neither, and the
 * caller dials with no subprotocol (on-box and first-boot lifeline callers).
 *
 * Throws on a non-OK mint response or a malformed body so the caller can
 * fall through to a relayed path. The mint gates the dial behind it, so it
 * carries the ground-station request deadline rather than the browser's
 * multi-minute default.
 */
export async function mintWsTicket(
  ctx: RequestContext,
  scope: WsAuthScope,
  signal?: AbortSignal,
): Promise<string | null> {
  const session = ctx.apiKey ? null : dashboardSessionFor(ctx.baseUrl);
  let credential: Record<string, string>;
  if (ctx.apiKey) credential = { "X-ADOS-Key": ctx.apiKey };
  else if (session) credential = { [DASHBOARD_SESSION_HEADER]: session };
  else return null;
  return requestWsTicket(ctx.baseUrl, credential, scope, {
    signal,
    fetch: (url, init) => timedFetch(url, init, GS_FETCH_TIMEOUT_MS),
  });
}

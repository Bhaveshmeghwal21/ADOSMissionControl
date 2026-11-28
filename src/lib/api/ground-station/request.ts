// HTTP request context and shared fetch helper for ground station API modules.
//
// `gsRequest` is `agentRequest` with the ground-station deadline and the
// dashboard-PIN session header, so both surfaces share one transport, one
// deadline mechanism and one error type (`AgentHttpError`).

import { agentRequest } from "@/lib/agent/agent-client/transport";
import {
  DASHBOARD_SESSION_HEADER,
  dashboardSessionFor,
} from "@/lib/agent/local-pair/dashboard-session";

/**
 * Per-request deadline for ground-station REST calls.
 *
 * Longer than the agent default because some of these are genuine
 * state-changing operations (a WFB pair, a mesh role transition) rather than
 * a status poll, and still far under the browser's multi-minute hang.
 */
export const GS_FETCH_TIMEOUT_MS = 15000;

export interface RequestContext {
  baseUrl: string;
  apiKey: string | null;
}

export async function gsRequest<T>(
  ctx: RequestContext,
  path: string,
  init?: RequestInit,
  timeoutMs: number = GS_FETCH_TIMEOUT_MS,
): Promise<T> {
  const headers: Record<string, string> = {
    ...(init?.headers as Record<string, string>),
  };
  if (!ctx.apiKey) {
    // An operator-LAN browser unlocked with the node's dashboard PIN.
    const session = dashboardSessionFor(ctx.baseUrl);
    if (session) headers[DASHBOARD_SESSION_HEADER] = session;
  }
  return agentRequest<T>(ctx, path, { ...init, headers, timeoutMs });
}

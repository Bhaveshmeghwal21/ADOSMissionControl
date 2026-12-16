/**
 * @module agent/agent-client/remote-access
 * @description The agent's Tailscale remote-access routes: read the node's
 * Tailscale state, install it, log it in, publish the node over HTTPS on the
 * tailnet, and log it out. Every mutation needs the paired key (or a dashboard
 * PIN session) like the agent's other admin routes.
 * @license GPL-3.0-only
 */

import {
  AGENT_ROUTES,
  type TailscaleConnectResult,
  type TailscaleStatus,
} from "../agent-api.generated";
import { agentRequest, type RequestContext } from "./transport";

/** `tailscale up` waits up to 20 s for a login link, and the install script
 * only has to start; both outlast the default request deadline. */
const TAILSCALE_ACTION_TIMEOUT_MS = 30_000;

export function getTailscaleStatus(ctx: RequestContext): Promise<TailscaleStatus> {
  const route = AGENT_ROUTES.getRemoteAccessTailscale;
  return agentRequest(ctx, route.path, {
    schema: route.response,
    allowSchemaFallback: true,
  });
}

export function installTailscale(ctx: RequestContext): Promise<TailscaleStatus> {
  const route = AGENT_ROUTES.postRemoteAccessTailscaleInstall;
  return agentRequest(ctx, route.path, {
    method: "POST",
    schema: route.response,
    allowSchemaFallback: true,
    timeoutMs: TAILSCALE_ACTION_TIMEOUT_MS,
  });
}

export function connectTailscale(
  ctx: RequestContext,
  authKey?: string,
): Promise<TailscaleConnectResult> {
  const route = AGENT_ROUTES.postRemoteAccessTailscaleConnect;
  return agentRequest(ctx, route.path, {
    method: "POST",
    body: JSON.stringify(authKey ? { auth_key: authKey } : {}),
    schema: route.response,
    allowSchemaFallback: true,
    timeoutMs: TAILSCALE_ACTION_TIMEOUT_MS,
  });
}

export function setTailscaleHttps(
  ctx: RequestContext,
  enabled: boolean,
): Promise<TailscaleStatus> {
  const route = AGENT_ROUTES.postRemoteAccessTailscaleHttps;
  return agentRequest(ctx, route.path, {
    method: "POST",
    body: JSON.stringify({ enabled }),
    schema: route.response,
    allowSchemaFallback: true,
    timeoutMs: TAILSCALE_ACTION_TIMEOUT_MS,
  });
}

export function logoutTailscale(ctx: RequestContext): Promise<TailscaleStatus> {
  const route = AGENT_ROUTES.postRemoteAccessTailscaleLogout;
  return agentRequest(ctx, route.path, {
    method: "POST",
    schema: route.response,
    allowSchemaFallback: true,
    timeoutMs: TAILSCALE_ACTION_TIMEOUT_MS,
  });
}

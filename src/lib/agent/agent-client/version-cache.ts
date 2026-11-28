/**
 * @module agent/agent-client/version-cache
 * @description Module-level cache for `/api/version` responses. A settled
 * answer is reused until it expires, and concurrent callers for the same
 * agent share the one request already in flight.
 * @license GPL-3.0-only
 */

import { AGENT_ROUTES, type AgentVersion } from "../agent-api.generated";
import { agentRequest, type RequestContext } from "./transport";

const CAPABILITY_TTL_MS = 5 * 60 * 1000;

interface CachedVersion {
  info: AgentVersion;
  expiresAt: number;
}

const versionCache = new Map<string, CachedVersion>();
/** The request currently in flight per agent, removed when it settles. */
const inFlight = new Map<string, Promise<AgentVersion | null>>();

/**
 * Fetch the agent's wire-protocol version + capability flags.
 * Returns null when the read fails (the agent unreachable or restarting);
 * a failure is never cached. A success is cached for 5 minutes per baseUrl+apiKey; callers that ask
 * while a request is in flight await that request instead of sending their
 * own. `force` skips both and asks again.
 */
export function fetchVersionInfo(
  ctx: RequestContext,
  opts?: { force?: boolean },
): Promise<AgentVersion | null> {
  const key = `${ctx.baseUrl}|${ctx.apiKey ?? ""}`;
  if (!opts?.force) {
    const cached = versionCache.get(key);
    if (cached && Date.now() < cached.expiresAt) {
      return Promise.resolve(cached.info);
    }
    const pending = inFlight.get(key);
    if (pending) return pending;
  }
  const request = requestVersionInfo(ctx, key).finally(() => {
    if (inFlight.get(key) === request) inFlight.delete(key);
  });
  inFlight.set(key, request);
  return request;
}

async function requestVersionInfo(
  ctx: RequestContext,
  key: string,
): Promise<AgentVersion | null> {
  let info: AgentVersion;
  try {
    const route = AGENT_ROUTES.getVersion;
    info = await agentRequest(ctx, route.path, { schema: route.response });
  } catch (err) {
    if (process.env.NODE_ENV !== "production") {
      console.debug("[agent-client] getVersion failed:", err);
    }
    // A failure (the deadline firing during bring-up, a refused connection
    // while the agent restarts, a schema mismatch) is transient: caching it
    // would pin the node's capability set to empty long after it recovered.
    // Leave the cache empty so the next caller retries.
    versionCache.delete(key);
    return null;
  }
  versionCache.set(key, {
    info,
    expiresAt: Date.now() + CAPABILITY_TTL_MS,
  });
  return info;
}

/**
 * Capability flag presence check. `info` is null while the version read has
 * not landed (agent unreachable); that reads as feature absent until it does.
 */
export function agentSupports(
  info: AgentVersion | null | undefined,
  capability: string,
): boolean {
  if (!info) return false;
  return info.capabilities.includes(capability);
}

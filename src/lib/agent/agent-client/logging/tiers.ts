/**
 * @module agent/agent-client/logging
 * @description Proxy transport, constants and query-string helpers.
 * @license GPL-3.0-only
 */

import type { RequestContext } from "../transport";
import { AGENT_FETCH_TIMEOUT_MS, timedFetch } from "../timeout";
import type { QueryParams, LoggingSource } from "./types";

// ── Transport ─────────────────────────────────────────────────────────

/** The agent REST port; the observability proxy bridge lives here. */
export const FASTAPI_PORT = 8080;
export const PROXY_PREFIX = "/api/v2/observability";

/** Cadence of the relayed live tail's query poll. */
export const RELAY_TAIL_POLL_MS = 2000;
/** Rows per relayed tail poll page and per relayed export page. A relayed
 * response body is capped near 69 KB, and a stored log row with its fields
 * runs a few hundred bytes, so a page this size leaves headroom. */
export const RELAY_PAGE_ROWS = 100;
/** Pages one relayed tail poll may walk. A burst beyond this many rows in
 * one poll interval skips ahead to the newest rather than lagging behind. */
export const RELAY_TAIL_MAX_PAGES = 10;

/** Longest the streaming export may wait for its next bytes (headers first,
 * then each chunk). An inactivity bound, not a total one: a large window
 * that keeps arriving is never cut off, while a silently-dead socket is. */
export const EXPORT_IDLE_TIMEOUT_MS = AGENT_FETCH_TIMEOUT_MS * 10;

/** The push write waits for the agent's own result poll (up to ~8 s) before
 * it answers, so its deadline sits well above the read default. */
export const PUSH_TIMEOUT_MS = AGENT_FETCH_TIMEOUT_MS * 10;

/** The source every store answer is attributed to when the body carries none. */
export const PROXY_SOURCE: LoggingSource = "proxy";

/** Statuses that mean the store is not serving the request. */
export const UNAVAILABLE_STATUSES = new Set([404, 501, 502, 503]);

/** Statuses that are real errors for the request, not a missing store. */
export function isHardError(status: number): boolean {
  return status === 400 || status === 401 || status === 403 || status === 429;
}

/** Whether a non-OK body is the agent's own "store not serving" answer: the
 * observability proxy replies `503 {"error":{"code":"service_unavailable"}}`
 * when it cannot reach the store's socket. A relay or gateway failure
 * (`{"detail": …}`) is not this answer, so it never reads as "store off". */
export function isStoreOffBody(status: number, body: string): boolean {
  if (status !== 503) return false;
  try {
    const parsed = JSON.parse(body) as { error?: { code?: unknown } } | null;
    return parsed?.error?.code === "service_unavailable";
  } catch {
    return false;
  }
}

/** The store did not serve the request. `status` is the HTTP status when
 * something answered, or null when nothing did (network error, unusable base
 * URL). `storeOff` is set only when the agent itself said its store is not
 * serving ({@link isStoreOffBody}). */
export class LogdUnavailableError extends Error {
  constructor(
    readonly status: number | null,
    message: string,
    readonly storeOff = false,
  ) {
    super(message);
    this.name = "LogdUnavailableError";
  }
}

/** True when the agent answered and said its Black Box store (`ados-logd`)
 * is not serving: the store is off (the default) or stopped. A network or
 * relay failure is not this: the node may have a running store this GCS
 * cannot reach. */
export function isLogStoreOff(err: unknown): boolean {
  return err instanceof LogdUnavailableError && err.storeOff;
}

export class LogdHardError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "LogdHardError";
  }
}

/** Build the proxy origin from the agent's REST base URL. The host is taken
 * from `ctx.baseUrl` (which already carries the resolved hostname/IP) and
 * only the port + path prefix change.
 *
 * Under relay there is no port to swap: `ctx.baseUrl` is the ground
 * station's relay-proxy prefix, which already lands on the drone's own
 * `:8080`. Rebuilding an origin here would discard the prefix and dial the
 * GROUND STATION's own REST port, returning the ground station's own logs
 * labelled as the drone's. So the relay keeps the prefix verbatim and
 * appends the proxy path — no `new URL()`, no port surgery. */
export function proxyBase(ctx: RequestContext): { origin: string; prefix: string } {
  const prefix = `${PROXY_PREFIX}/v1`;
  if (ctx.relay) {
    return { origin: ctx.baseUrl, prefix };
  }
  const u = new URL(ctx.baseUrl);
  // http: on LAN; https: cloud origins won't take this path
  return { origin: `${u.protocol}//${u.hostname}:${FASTAPI_PORT}`, prefix };
}

/** Wrap an export body so a read that waits longer than `idleMs` for the
 * next chunk aborts the request. The timer runs only while a read is
 * outstanding, so a consumer that pauses is never mistaken for a stall. */
export function withIdleDeadline(
  body: ReadableStream<Uint8Array>,
  controller: AbortController,
  idleMs: number,
): ReadableStream<Uint8Array> {
  const reader = body.getReader();
  return new ReadableStream<Uint8Array>({
    async pull(out) {
      const timer = setTimeout(
        () => controller.abort(new DOMException("export stalled", "TimeoutError")),
        idleMs,
      );
      try {
        const { done, value } = await reader.read();
        if (done) out.close();
        else out.enqueue(value);
      } finally {
        clearTimeout(timer);
      }
    },
    cancel(reason) {
      return reader.cancel(reason);
    },
  });
}

/** The push route takes an integer session id; anything else would be
 * refused with a 400, so it is refused here with the reason. */
export function pushSessionId(session: string | undefined): number | undefined {
  if (session === undefined) return undefined;
  const n = Number(session);
  if (!Number.isInteger(n)) {
    throw new Error(`push failed: session ${session} is not a store session id`);
  }
  return n;
}

export function appendList(qs: URLSearchParams, key: string, vals?: string[]): void {
  if (!vals) return;
  for (const v of vals) {
    if (v != null && v !== "") qs.append(key, v);
  }
}

export function buildQueryString(params: QueryParams): string {
  const qs = new URLSearchParams();
  if (params.from) qs.set("from", params.from);
  if (params.to) qs.set("to", params.to);
  if (params.kind) qs.set("kind", params.kind);
  if (params.level) qs.set("level", params.level);
  if (params.text) qs.set("text", params.text);
  if (params.session) qs.set("session", params.session);
  if (params.limit != null) qs.set("limit", String(params.limit));
  if (params.cursor) qs.set("cursor", params.cursor);
  appendList(qs, "source", params.source);
  appendList(qs, "metric", params.metric);
  appendList(qs, "event_kind", params.event_kind);
  return qs.toString();
}
/** Issue one fetch against the proxy and return the parsed JSON body, or
 * throw a LogdUnavailable / LogdHard error. */
export async function fetchProxy(
  ctx: RequestContext,
  path: string,
  query: string,
): Promise<unknown> {
  let origin: string;
  let prefix: string;
  try {
    ({ origin, prefix } = proxyBase(ctx));
  } catch {
    throw new LogdUnavailableError(null, "unusable base url");
  }
  const url = `${origin}${prefix}${path}${query ? `?${query}` : ""}`;

  const headers: Record<string, string> = {};
  if (ctx.apiKey) headers["X-ADOS-Key"] = ctx.apiKey;

  let res: Response;
  try {
    // A deadline is mandatory: a half-open socket would otherwise hang
    // this await forever. The relay client carries a longer default
    // deadline than a LAN read (`ctx.defaultTimeoutMs`); `undefined` on the
    // LAN client falls back to `AGENT_FETCH_TIMEOUT_MS` inside `timedFetch`.
    res = await timedFetch(url, { headers }, ctx.defaultTimeoutMs);
  } catch (err) {
    throw new LogdUnavailableError(
      null,
      err instanceof Error ? err.message : "network error",
    );
  }
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    if (!isHardError(res.status) && UNAVAILABLE_STATUSES.has(res.status)) {
      throw new LogdUnavailableError(
        res.status,
        `${res.status}: ${detail}`,
        isStoreOffBody(res.status, detail),
      );
    }
    throw new LogdHardError(res.status, `${res.status}: ${detail}`);
  }
  return (await res.json()) as unknown;
}

/** Fetch `path` from the store. A refusal surfaces as a plain `Error` with
 * its status text; a store that is not serving is a
 * {@link LogdUnavailableError} reading `logd unavailable: …`, so callers can
 * tell a store that is off ({@link isLogStoreOff}) from an unreachable node. */
export async function queryProxy(
  ctx: RequestContext,
  path: string,
  query: string,
): Promise<unknown> {
  try {
    return await fetchProxy(ctx, path, query);
  } catch (err) {
    if (err instanceof LogdHardError) throw new Error(err.message);
    const status = err instanceof LogdUnavailableError ? err.status : null;
    throw new LogdUnavailableError(
      status,
      `logd unavailable: ${err instanceof Error ? err.message : String(err)}`,
      isLogStoreOff(err),
    );
  }
}

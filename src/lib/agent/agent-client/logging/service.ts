/**
 * @module agent/agent-client/logging
 * @description The `LoggingService` client.
 * @license GPL-3.0-only
 */

import type { RequestContext } from "../transport";
import { AGENT_FETCH_TIMEOUT_MS } from "../timeout";
import {
  normaliseBucket,
  normaliseHealth,
  normaliseQueryRow,
  normaliseSessionRow,
  normaliseStats,
} from "../logging-wire";
import { openLogTail, type LogTail, type LogTailHandlers } from "../log-tail";
import type {
  LoggingRow,
  SessionRow,
  AggregatePoint,
  QueryParams,
  AggregateParams,
  ExportFormat,
  ExportParams,
  PushParams,
  PushResult,
  SessionListParams,
  TailParams,
  LoggingSource,
  LoggingEnvelope,
  StatsResponse,
  HealthzResponse,
} from "./types";
import {
  PROXY_SOURCE,
  proxyBase,
  appendList,
  buildQueryString,
  queryProxy,
} from "./tiers";
import { asEnvelope } from "./envelope";
import { pollRelayTail } from "./relay-tail";
import { exportWindow } from "./export";
import { pushWindow } from "./push";

export class LoggingService {
  private ctx: RequestContext;

  constructor(ctx: RequestContext) {
    this.ctx = ctx;
  }

  // ── query ────────────────────────────────────────────────────────────

  /** Keyset-paginated rows. Generic over the row type for the chosen
   * `kind` (defaults to logs). */
  async query<T = LoggingRow>(
    params: QueryParams = {},
  ): Promise<LoggingEnvelope<T>> {
    const query = buildQueryString(params);
    const body = await queryProxy(this.ctx, "/query", query);
    const kind = params.kind ?? "logs";
    return asEnvelope<T>(
      body,
      PROXY_SOURCE,
      (raw, idx) => normaliseQueryRow(kind, raw, idx) as T,
    );
  }

  /** Async iterator that walks every page of a query (newest first). Stops
   * when the server returns a null cursor. Caps total pages so a runaway
   * cursor can never spin forever. */
  async *queryAll<T = LoggingRow>(
    params: QueryParams = {},
    opts: { maxPages?: number } = {},
  ): AsyncGenerator<T, void, void> {
    const maxPages = opts.maxPages ?? 100;
    let cursor: string | undefined = params.cursor;
    let pages = 0;
    do {
      const page: LoggingEnvelope<T> = await this.query<T>({ ...params, cursor });
      for (const row of page.data) yield row;
      cursor = page.page.next_cursor ?? undefined;
      pages += 1;
      if (page.data.length === 0) break;
    } while (cursor && pages < maxPages);
  }

  // ── tail ─────────────────────────────────────────────────────────────

  /** Open a live log tail (`kind=logs`). Each row reaches `handlers.onRow`
   * already normalised, and a dropped or refused tail reaches
   * `handlers.onError` once.
   *
   * On the LAN the tail is the store's SSE stream, read with `fetch` so the
   * key travels in the `X-ADOS-Key` header, never in the URL. The relay
   * carries unary request/response only, so a relayed tail polls the query
   * surface instead (see {@link pollTail}). Throws when no host is
   * resolvable (so the caller can fall back). */
  tail(params: TailParams, handlers: LogTailHandlers): LogTail {
    if (this.ctx.relay) return this.pollTail(params, handlers);
    const { origin, prefix } = proxyBase(this.ctx);
    const qs = new URLSearchParams(buildQueryString({ ...params, kind: "logs" }));
    if (params.replay != null) qs.set("replay", String(params.replay));
    const url = `${origin}${prefix}/tail?${qs.toString()}`;
    const headers: Record<string, string> = { Accept: "text/event-stream" };
    if (this.ctx.apiKey) headers["X-ADOS-Key"] = this.ctx.apiKey;
    return openLogTail(
      url,
      headers,
      this.ctx.defaultTimeoutMs ?? AGENT_FETCH_TIMEOUT_MS,
      handlers,
    );
  }

  /** The relayed live tail: polls the query surface (see
   * {@link pollRelayTail}). */
  private pollTail(params: TailParams, handlers: LogTailHandlers): LogTail {
    return pollRelayTail((p) => this.query<LoggingRow>(p), params, handlers);
  }


  // ── aggregate ──────────────────────────────────────────────────────────

  /** Downsampled metric series for charts. */
  async aggregate(
    params: AggregateParams,
  ): Promise<LoggingEnvelope<AggregatePoint>> {
    const qs = new URLSearchParams();
    appendList(qs, "metric", params.metric);
    if (params.from) qs.set("from", params.from);
    if (params.to) qs.set("to", params.to);
    if (params.session) qs.set("session", params.session);
    if (params.bucket) qs.set("bucket", params.bucket);
    if (params.agg) qs.set("agg", params.agg);
    appendList(qs, "group_by", params.group_by);
    const body = await queryProxy(this.ctx, "/aggregate", qs.toString());
    return asEnvelope(body, PROXY_SOURCE, normaliseBucket);
  }

  // ── sessions ───────────────────────────────────────────────────────────

  /** The boot / flight / manual session list. */
  async sessions(
    params: SessionListParams = {},
  ): Promise<LoggingEnvelope<SessionRow>> {
    const qs = new URLSearchParams();
    if (params.from) qs.set("from", params.from);
    if (params.to) qs.set("to", params.to);
    if (params.kind) qs.set("kind", params.kind);
    if (params.open != null) qs.set("open", String(params.open));
    if (params.limit != null) qs.set("limit", String(params.limit));
    if (params.cursor) qs.set("cursor", params.cursor);
    const body = await queryProxy(this.ctx, "/sessions", qs.toString());
    return asEnvelope(body, PROXY_SOURCE, normaliseSessionRow);
  }

  // ── export ───────────────────────────────────────────────────────────

  async export(params: ExportParams = {}): Promise<{
    stream: ReadableStream<Uint8Array>;
    format: ExportFormat;
    source: LoggingSource;
  }> {
    return exportWindow(this.ctx, params);
  }

  // ── push ───────────────────────────────────────────────────────────────

  /** Export a chosen window from the durable store to the paired cloud
   * account (see {@link pushWindow}). */
  async pushWindow(params: PushParams = {}): Promise<PushResult> {
    return pushWindow(this.ctx, params);
  }


  // ── stats / healthz ────────────────────────────────────────────────────

  /** DB + ingest + sync health. Drives the health/sync badge. A store-less
   * agent throws (the badge then renders "unknown"). */
  async stats(): Promise<StatsResponse> {
    const body = await queryProxy(this.ctx, "/stats", "");
    return { ...normaliseStats(body), source: PROXY_SOURCE };
  }

  /** Liveness/readiness probe. Returns `{ ok:false }` rather than throwing
   * when the store does not answer, so a reachability check is a single await. */
  async healthz(): Promise<HealthzResponse> {
    try {
      const body = await queryProxy(this.ctx, "/healthz", "");
      return { ...normaliseHealth(body), source: PROXY_SOURCE };
    } catch {
      return {
        ok: false,
        db_open: false,
        writer_alive: false,
        integrity: false,
        source: PROXY_SOURCE,
      };
    }
  }
}

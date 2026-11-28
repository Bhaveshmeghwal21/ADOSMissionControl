/**
 * @module agent/agent-client/logging
 * @description Envelope coercion for store answers.
 * @license GPL-3.0-only
 */

import { usToIso } from "../logging-wire";
import type { LoggingSource, LoggingEnvelope } from "./types";

/** Coerce a raw `/v1` JSON body into the typed envelope, mapping each wire
 * row through `mapRow` and tolerating extra fields the agent ships ahead of
 * the client. */
export function asEnvelope<T>(
  body: unknown,
  source: LoggingSource,
  mapRow: (raw: unknown, idx: number) => T,
): LoggingEnvelope<T> {
  const b = (body ?? {}) as Record<string, unknown>;
  const data = Array.isArray(b.data) ? b.data.map(mapRow) : [];
  const page = (b.page ?? {}) as Record<string, unknown>;
  const meta = (b.meta ?? {}) as Record<string, unknown>;
  return {
    data,
    page: {
      next_cursor:
        typeof page.next_cursor === "string" ? page.next_cursor : null,
      count: typeof page.count === "number" ? page.count : data.length,
    },
    meta: {
      // Trust the server's own `source` when present; else attribute to the
      // caller's default.
      source:
        meta.source === "logd" || meta.source === "proxy"
          ? (meta.source as LoggingSource)
          : source,
      v: typeof meta.v === "number" ? meta.v : 1,
      // The store stamps the server time as a microsecond epoch.
      ts:
        typeof meta.ts === "number"
          ? usToIso(meta.ts)
          : typeof meta.ts === "string"
            ? meta.ts
            : new Date().toISOString(),
      db_lag_ms: typeof meta.db_lag_ms === "number" ? meta.db_lag_ms : 0,
    },
  };
}

/**
 * @module whats-new
 * @description The read-only "What's new" feed: the public changelog at
 * `${OFFICIAL_PUBLIC_API_URL}/v1/changelog`, and the unread marker kept in this
 * browser. No account and no write path; offline simply means no feed.
 * @license GPL-3.0-only
 */

import { OFFICIAL_PUBLIC_API_URL } from "@/lib/config/endpoints";

/** One published release note. `bodyHtml` is untrusted and must be sanitised
 * before it is rendered. */
export interface WhatsNewEntry {
  id: string;
  repo: string | null;
  version: string;
  title: string;
  /** Epoch ms. */
  publishedAt: number;
  bodyHtml: string;
}

/** localStorage key holding the newest `publishedAt` the operator has seen. */
export const WHATS_NEW_LAST_SEEN_KEY = "ados:whatsnew:lastSeen";

/** Where the full changelog lives when the feed cannot load. */
export const CHANGELOG_PAGE_URL = "https://altnautica.com/changelog";

const FEED_LIMIT = 30;
const FETCH_TIMEOUT_MS = 8000;

/** Coerce the endpoint's `{ entries: [...] }` body, dropping malformed rows,
 * newest first. */
export function parseWhatsNew(body: unknown): WhatsNewEntry[] {
  const raw = (body as { entries?: unknown } | null)?.entries;
  if (!Array.isArray(raw)) return [];
  const out: WhatsNewEntry[] = [];
  for (const row of raw) {
    if (!row || typeof row !== "object") continue;
    const r = row as Record<string, unknown>;
    if (typeof r.id !== "string" || typeof r.title !== "string") continue;
    if (typeof r.publishedAt !== "number" || !Number.isFinite(r.publishedAt)) continue;
    out.push({
      id: r.id,
      repo: typeof r.repo === "string" ? r.repo : null,
      version: typeof r.version === "string" ? r.version : "",
      title: r.title,
      publishedAt: r.publishedAt,
      bodyHtml: typeof r.bodyHtml === "string" ? r.bodyHtml : "",
    });
  }
  return out.sort((a, b) => b.publishedAt - a.publishedAt);
}

/** Fetch the latest entries. Throws on any transport or HTTP failure. */
export async function fetchWhatsNew(): Promise<WhatsNewEntry[]> {
  const res = await fetch(`${OFFICIAL_PUBLIC_API_URL}/v1/changelog?limit=${FEED_LIMIT}`, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`changelog HTTP ${res.status}`);
  return parseWhatsNew(await res.json());
}

/** The newest `publishedAt` the operator has opened the panel on, or 0. */
export function readLastSeen(): number {
  try {
    const n = Number(localStorage.getItem(WHATS_NEW_LAST_SEEN_KEY));
    return Number.isFinite(n) ? n : 0;
  } catch {
    return 0;
  }
}

/** Record that the operator has seen everything up to `publishedAt`. */
export function writeLastSeen(publishedAt: number): void {
  try {
    localStorage.setItem(WHATS_NEW_LAST_SEEN_KEY, String(publishedAt));
  } catch {
    // Storage unavailable (private mode): the dot simply comes back.
  }
}

/**
 * @module plugins/registry-client
 * @description Anonymous reads of the extension registry's public HTTP API
 * (`GET /v1/plugins`, `/v1/plugins/<id>`, `/v1/plugins/<id>/<version>`).
 * @license GPL-3.0-only
 */

import { useEffect, useState } from "react";

import { OFFICIAL_PLUGIN_REGISTRY_URL } from "@/lib/config/endpoints";

/** Fetch one registry path; null on 404, throws on any other failure. */
export async function fetchRegistryJson<T>(path: string): Promise<T | null> {
  const res = await fetch(`${OFFICIAL_PLUGIN_REGISTRY_URL}${path}`, {
    headers: { Accept: "application/json" },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`registry HTTP ${res.status}`);
  return (await res.json()) as T;
}

/** Registry read state: `undefined` while loading, `null` when missing or
 * failed, the body otherwise. A null `path` skips the read. */
export function useRegistryJson<T>(path: string | null): T | null | undefined {
  const [result, setResult] = useState<{ path: string; body: T | null } | null>(null);
  useEffect(() => {
    if (!path) return;
    let live = true;
    fetchRegistryJson<T>(path)
      .then((body) => live && setResult({ path, body }))
      .catch(() => live && setResult({ path, body: null }));
    return () => {
      live = false;
    };
  }, [path]);
  if (!path) return null;
  return result?.path === path ? result.body : undefined;
}

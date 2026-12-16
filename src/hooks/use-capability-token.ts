"use client";

/**
 * @module use-capability-token
 * @description Per-(plugin, drone) capability-token hook.
 *
 * Mints and refreshes a capability token bound to one plugin install on
 * one drone through the agent's `POST /api/plugins/capability-token`
 * (`X-ADOS-Key` auth). Token `iss = "agent:<deviceId>"`, signed with the
 * per-pairing HKDF-derived HMAC secret.
 *
 * The token auto-refreshes 60s before its `expiresAt` claim. Multiple
 * iframes for the same `(pluginId, deviceId)` pair share one
 * in-flight promise via a module-level cache, so a freshly-mounted slot
 * does not duplicate-mint while a sibling slot already has one in flight.
 *
 * Mint helpers + the dedupe cache live at `./capability-token-mint.ts`.
 *
 * @license GPL-3.0-only
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { resolveLanAgent } from "@/lib/agent/resolve-agent";
import { type TokenClaims } from "@/lib/plugins/capability-token-claims";
import {
  REFRESH_LEAD_MS,
  mintLan,
  readCache,
  readInflight,
  writeInflight,
  type MintedToken,
} from "./capability-token-mint";

export { __resetCapabilityTokenCacheForTests } from "./capability-token-mint";

export interface UseCapabilityTokenResult {
  /** Base64-encoded JSON-claim token. `null` while loading or after an error. */
  token: string | null;
  /** Decoded claims. `null` while loading or after an error. */
  claims: TokenClaims | null;
  /** Force a fresh mint, bypassing the cache. */
  refresh: () => Promise<void>;
  /** True while the first mint is in flight or a refresh is running. */
  loading: boolean;
  /** Last error from a mint attempt; cleared on a successful mint. */
  error: Error | null;
}

/** Mint through the drone's agent, reached with the shared plugin LAN resolver. */
function mintLanFor(deviceId: string, pluginId: string): Promise<MintedToken> {
  const lan = resolveLanAgent(deviceId);
  return mintLan(lan?.agentUrl ?? null, lan?.apiKey ?? null, pluginId);
}

/**
 * @param pluginId Manifest (reverse-DNS) plugin id; the agent mint looks the
 *                 install up by it.
 * @param deviceId Bare agent device id.
 */
export function useCapabilityToken(
  pluginId: string,
  deviceId: string,
): UseCapabilityTokenResult {
  const [state, setState] = useState<{
    token: string | null;
    claims: TokenClaims | null;
    error: Error | null;
    loading: boolean;
  }>({ token: null, claims: null, error: null, loading: true });

  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Bumped when the dedupe key changes and on unmount. A mint (or its refresh
  // timer) started under an older key answered for another plugin or drone,
  // so its token must never become this hook's token.
  const sessionRef = useRef(0);
  // Mint inputs are read through a ref so the effect stays keyed only on
  // `cacheKey`; otherwise it would re-fire and flood the mint endpoint.
  const inputsRef = useRef({ pluginId, deviceId });
  inputsRef.current = { pluginId, deviceId };

  const cacheKey = useMemo(() => `${pluginId}|${deviceId}`, [pluginId, deviceId]);

  const doMint = useCallback(
    async (force: boolean): Promise<MintedToken> => {
      const cached = !force ? readCache(cacheKey) : null;
      if (cached) return cached;
      // A forced refresh skips the cache (its token is expiring) but joins a
      // mint already in flight: that mint is newer than the cached token, and
      // a burst of expiry callbacks must not start one mint each.
      const inflight = readInflight(cacheKey);
      if (inflight) return inflight;

      const inputs = inputsRef.current;
      const promise = mintLanFor(inputs.deviceId, inputs.pluginId);
      writeInflight(cacheKey, promise);
      return promise;
    },
    [cacheKey],
  );

  const runRef = useRef<(force: boolean) => Promise<void>>(async () => {});
  const scheduleRefresh = useCallback((claims: TokenClaims) => {
    if (refreshTimer.current) clearTimeout(refreshTimer.current);
    const session = sessionRef.current;
    const delay = Math.max(claims.expiresAt - Date.now() - REFRESH_LEAD_MS, 0);
    refreshTimer.current = setTimeout(() => {
      if (session === sessionRef.current) void runRef.current(true);
    }, delay);
  }, []);

  const run = useCallback(
    async (force: boolean): Promise<void> => {
      const session = sessionRef.current;
      setState((s) => ({ ...s, loading: true }));
      try {
        const minted = await doMint(force);
        if (session !== sessionRef.current) return;
        setState({
          token: minted.token,
          claims: minted.claims,
          error: null,
          loading: false,
        });
        scheduleRefresh(minted.claims);
      } catch (err) {
        if (session !== sessionRef.current) return;
        setState((s) => ({
          ...s,
          loading: false,
          error: err instanceof Error ? err : new Error(String(err)),
        }));
      }
    },
    [doMint, scheduleRefresh],
  );
  runRef.current = run;

  useEffect(() => {
    // The previous key's token authorises another plugin or drone; it must
    // not stay visible while this key's mint is in flight.
    setState({ token: null, claims: null, error: null, loading: true });
    void runRef.current(false);
    return () => {
      sessionRef.current += 1;
      if (refreshTimer.current) {
        clearTimeout(refreshTimer.current);
        refreshTimer.current = null;
      }
    };
    // Key only on the dedupe identity. Mint inputs are read through
    // `inputsRef`; refreshes go through `runRef`.
  }, [cacheKey]);

  const refresh = useCallback(() => runRef.current(true), []);

  return {
    token: state.token,
    claims: state.claims,
    loading: state.loading,
    error: state.error,
    refresh,
  };
}

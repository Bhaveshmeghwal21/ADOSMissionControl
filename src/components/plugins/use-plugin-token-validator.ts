"use client";

/**
 * @module use-plugin-token-validator
 * @description Builds a `BridgeTokenValidatorOptions` for one plugin
 * iframe, AND returns the minted token the iframe must stamp onto its
 * envelopes. The bridge runs the validator on every RPC envelope and
 * rejects any call whose token fails one of the 5 checks (presence,
 * expiry, plugin id, agent id, signature against the right issuer
 * secret).
 *
 * Composition:
 *
 *   1. `useCapabilityToken(pluginId, deviceId)` mints and refreshes the
 *      agent-issued token for this (plugin, drone) pair. Both halves of the
 *      mint are returned: `validator` for the bridge and `token` for the
 *      caller to publish into the iframe. The two MUST come from one hook
 *      call — a second `useCapabilityToken` for the same pair would mint
 *      twice and could hand the iframe a token the validator is not
 *      expecting.
 *
 *      `onTokenExpired` is wired to `refresh()` so a verifier-side expiry
 *      immediately triggers a fresh mint, which re-renders and re-publishes
 *      through the same channel.
 *
 *   2. Per-pairing HMAC secret (`deriveAgentTokenSecret(pairingKey)`)
 *      resolves the `agent:<deviceId>` issuer family. HKDF-SHA256 derivation
 *      mirrors the agent's `derive_agent_token_secret`, so a token signed by
 *      the agent verifies here without round-tripping the raw pairing key
 *      over the network. The pairing key comes from the local-nodes store.
 *
 *   3. Every other issuer (`local`, `cloud`) raises `TokenInvalid`, so the
 *      bridge denies any envelope not signed by the node's own agent.
 *
 * @license GPL-3.0-only
 */

import { useCallback, useMemo, useRef } from "react";

import { useCapabilityToken } from "@/hooks/use-capability-token";
import type { BridgeTokenValidatorOptions } from "@/lib/plugins/bridge";
import {
  TokenInvalid,
  deriveAgentTokenSecret,
  type IssuerKind,
} from "@/lib/plugins/capability-token-claims";
import { useLocalNodesStore } from "@/stores/local-nodes-store";

interface UsePluginTokenValidatorOptions {
  /** Manifest (reverse-DNS) plugin id (agent mint). */
  pluginId: string;
  /** Bare agent device id this iframe is bound to (token `agentId`). The
   * caller gates on its presence before mounting this hook. */
  deviceId: string;
}

/**
 * What the caller needs to run a validated plugin iframe: the bridge's
 * verification options AND the token the iframe must stamp onto its
 * envelopes. Both come from a single mint.
 */
export interface PluginTokenValidator {
  validator: BridgeTokenValidatorOptions;
  /**
   * The minted capability token, or `null` while the first mint is in flight
   * or after a mint error. The caller publishes this into the iframe; the
   * bridge answers `capability_denied:token_missing` for any envelope that
   * arrives without it.
   */
  token: string | null;
}

/**
 * Build the validator for one (plugin, deviceId) pair, and surface
 * the minted token alongside it. The caller passes `validator` and `token`
 * to `<PluginIframeHost>`; the host wires the first into the bridge dispatch
 * pipeline and posts the second into the iframe.
 */
export function usePluginTokenValidator(
  opts: UsePluginTokenValidatorOptions,
): PluginTokenValidator {
  const { pluginId, deviceId } = opts;

  // Pairing key for this deviceId, used as HKDF input material to derive the
  // per-pairing HMAC secret the agent signed with.
  const pairingKey = useLocalNodesStore(
    (s) => s.nodes.find((n) => n.deviceId === deviceId)?.apiKey ?? null,
  );

  // One mint per (plugin, device): `token` goes to the iframe, `refresh`
  // arms the validator's expiry callback. Minting twice for the same pair
  // would let the published token and the verified token diverge.
  const capabilityToken = useCapabilityToken(pluginId, deviceId);
  const refresh = capabilityToken.refresh;

  // Stash latest secret material in refs so the resolver closure stays
  // pinned across renders (the bridge captures the validator object
  // once; we want fresh secrets read on every dispatch).
  const pairingKeyRef = useRef(pairingKey);
  pairingKeyRef.current = pairingKey;

  // Per-validator key cache. Importing a CryptoKey is async and the
  // result is stable for the lifetime of the secret; cache by the
  // secret material to avoid re-importing on every RPC.
  const keyCache = useRef<Map<string, Promise<CryptoKey>>>(new Map());
  const cachedKey = useCallback(
    (material: string, load: () => Promise<CryptoKey>): Promise<CryptoKey> => {
      const cached = keyCache.current.get(material);
      if (cached) return cached;
      const loaded = load();
      keyCache.current.set(material, loaded);
      return loaded;
    },
    [],
  );

  const secretResolver = useCallback(
    async (kind: IssuerKind, _subject: string): Promise<CryptoKey[]> => {
      if (kind !== "agent") {
        throw new TokenInvalid(`${kind}-issuer tokens are not accepted by the GCS bridge`);
      }
      const pairing = pairingKeyRef.current;
      if (!pairing) {
        throw new TokenInvalid(
          "pairing key unavailable; cannot derive per-pairing HMAC secret",
        );
      }
      return [
        await cachedKey(`agent:${pairing}`, () =>
          deriveAgentTokenSecret(pairing),
        ),
      ];
    },
    [cachedKey],
  );

  const onTokenExpired = useCallback(() => {
    // Fire-and-forget. The hook surfaces the error if the mint fails;
    // the bridge has already responded `capability_denied:token_expired`
    // to the iframe, and the fresh token is re-published by the host on
    // the next render.
    void refresh().catch(() => {
      /* swallowed; surfaced via `useCapabilityToken` */
    });
  }, [refresh]);

  const validator = useMemo<BridgeTokenValidatorOptions>(
    () => ({
      expectedAgentId: deviceId,
      secretResolver,
      onTokenExpired,
    }),
    [deviceId, secretResolver, onTokenExpired],
  );

  return { validator, token: capabilityToken.token };
}

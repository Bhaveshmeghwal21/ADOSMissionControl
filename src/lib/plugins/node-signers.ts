/**
 * @module plugins/node-signers
 * @description The plugin signing keys enrolled on a node, read from the
 * agent's `GET /api/plugins/signers`, and the install-time key resolver that
 * trusts them alongside the compiled-in first-party keys.
 *
 * A fleet that signs its own extensions enrols its public key on the node
 * (`/etc/ados/plugin-keys/<signer-id>.pem`); the agent then accepts archives
 * signed with it. Mission Control trusts exactly that set for an install on
 * the node, so a closed fleet's self-signed extensions install from here too.
 * Node keys verify archives; they never confer first-party status, which stays
 * the hand-listed table in `plugins/signing-keys`.
 *
 * @license GPL-3.0-only
 */

import { z } from "zod";

import {
  agentRequest,
  type RequestContext,
} from "@/lib/agent/agent-client/transport";

import type { SignerKeyResolver } from "./archive-signature";
import { importEnrolledSignerKey, importSpkiVerifyKey } from "./signing-keys";

/** One signing key enrolled on a node. */
export interface NodeSigner {
  signerId: string;
  /** SubjectPublicKeyInfo DER, base64. */
  spkiBase64: string;
  /** The agent's own first-party flag; informational only on the GCS. */
  firstParty: boolean;
}

/** Shown when a third-party signer must be checked and no node can answer. */
export const NO_SIGNER_SOURCE =
  "Connect a node that has this signer enrolled, then retry.";

const SignersResponse = z.object({
  signers: z.array(
    z.object({
      signer_id: z.string().min(1),
      spki_base64: z.string().min(1),
      first_party: z.boolean(),
    }),
  ),
});

/** Read the signing keys enrolled on the node reached through `ctx`. */
export async function fetchNodeSigners(ctx: RequestContext): Promise<NodeSigner[]> {
  const body = await agentRequest(ctx, "/api/plugins/signers", {
    schema: SignersResponse,
  });
  return body.signers.map((s) => ({
    signerId: s.signer_id,
    spkiBase64: s.spki_base64,
    firstParty: s.first_party,
  }));
}

/**
 * A memoized loader for the union of signers enrolled on `contexts`. Nodes
 * that fail to answer are skipped; when none answers (or there are none) the
 * loader rejects with {@link NO_SIGNER_SOURCE}. A successful read is shared by
 * later calls, so one dialog session reads each node at most once; a failed
 * read is forgotten, so a retry asks again.
 */
export function loadNodeSigners(
  contexts: ReadonlyArray<RequestContext>,
): () => Promise<NodeSigner[]> {
  let pending: Promise<NodeSigner[]> | null = null;
  return () => {
    if (pending) return pending;
    const attempt = (async () => {
      const results = await Promise.allSettled(contexts.map(fetchNodeSigners));
      const answered = results.filter(
        (r): r is PromiseFulfilledResult<NodeSigner[]> => r.status === "fulfilled",
      );
      if (answered.length === 0) throw new Error(NO_SIGNER_SOURCE);
      return answered.flatMap((r) => r.value);
    })();
    pending = attempt;
    attempt.catch(() => {
      if (pending === attempt) pending = null;
    });
    return attempt;
  };
}

/**
 * A resolver that tries the first-party table first, then the node signers.
 * A first-party signer id always resolves to the compiled-in key, so a node
 * cannot substitute its own key under a first-party id. Node signers are only
 * loaded when a non-first-party signer is met, so a first-party install makes
 * no extra request and does not depend on a node answering.
 *
 * Two nodes may enrol different keys under one signer id; every distinct key
 * is a candidate and the archive verifies if any of them signed it. Keys are
 * cached by SPKI, never by signer id. A key that fails to import is skipped.
 */
export function createSignerResolver(
  nodeSigners: ReadonlyArray<NodeSigner> | (() => Promise<ReadonlyArray<NodeSigner>>),
): SignerKeyResolver {
  const load = typeof nodeSigners === "function" ? nodeSigners : async () => nodeSigners;
  const imported = new Map<string, Promise<CryptoKey>>();
  const importOnce = (spki: string) => {
    let key = imported.get(spki);
    if (!key) {
      key = importSpkiVerifyKey(spki);
      imported.set(spki, key);
    }
    return key;
  };
  return async (signerId) => {
    const firstParty = await importEnrolledSignerKey(signerId);
    if (firstParty) return firstParty;
    const spkis = new Set(
      (await load()).filter((s) => s.signerId === signerId).map((s) => s.spkiBase64),
    );
    const keys = await Promise.allSettled([...spkis].map(importOnce));
    const usable = keys
      .filter((k): k is PromiseFulfilledResult<CryptoKey> => k.status === "fulfilled")
      .map((k) => k.value);
    return usable.length > 0 ? usable : null;
  };
}

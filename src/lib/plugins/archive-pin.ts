/**
 * @module plugins/archive-pin
 * @description Pins a plugin archive fetched by URL to the exact bytes the
 * operator installed, and refuses to run anything else.
 *
 * A GCS-only plugin installed without a cloud session keeps no copy of its
 * bundle: every mount re-fetches the published archive. Without a pin, a
 * release asset replaced after install would run under the permissions and
 * trust the operator granted to the original. At install the archive is
 * hashed and its signature verified; at every mount the fetched bytes must
 * hash to the pinned value and still verify under the pinned signer.
 *
 * @license GPL-3.0-only
 */

import type JSZip from "jszip";

import {
  assertInstallableSignature,
  verifyArchiveSignature,
  type SignerKeyResolver,
} from "./archive-signature";
import {
  importEnrolledSignerKey,
  importSpkiVerifyKey,
  isEnrolledFirstPartySigner,
} from "./signing-keys";

/** What an install pinned about its archive. */
export interface ArchivePin {
  /** Lowercase hex sha256 of the archive bytes. */
  sha256: string;
  /** The signer the archive verified under at install, or null if unsigned. */
  signerId: string | null;
  /** SPKI base64 of the node-enrolled key a non-first-party signer verified
   * under at install. Never set for a first-party signer. */
  signerSpkiBase64?: string;
}

/** Fetch a published archive through the same-origin release proxy. */
export async function fetchRegistryArchive(
  url: string,
  fetchImpl: typeof fetch = fetch,
): Promise<Uint8Array> {
  const res = await fetchImpl(`/api/registry-archive?url=${encodeURIComponent(url)}`);
  if (!res.ok) throw new Error(`archive fetch failed: HTTP ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

/** Lowercase hex sha256 of `bytes`. */
export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const buf = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buf).set(bytes);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", buf));
  let hex = "";
  for (const b of digest) hex += b.toString(16).padStart(2, "0");
  return hex;
}

/**
 * Verify an archive at install and return its pin. Throws when the bytes do
 * not match the hash the registry published, the signature is invalid, or the
 * archive is unsigned and `allowUnsigned` (Developer mode) is not set.
 *
 * A signer that is not first-party verified under a key enrolled on a node;
 * its SPKI is recorded so a later mount verifies without that node.
 */
export async function pinArchive(
  bytes: Uint8Array,
  opts: {
    expectedSha256?: string;
    manifestSignerId?: string | null;
    resolveKey?: SignerKeyResolver;
    allowUnsigned?: boolean;
  } = {},
): Promise<ArchivePin> {
  const sha256 = await sha256Hex(bytes);
  const expected = opts.expectedSha256?.trim().toLowerCase();
  if (expected && expected !== sha256) {
    throw new Error("archive does not match the hash its registry entry publishes");
  }
  // jszip is loaded on first use so it stays out of every route's first-load bundle.
  const { default: JSZipLib } = await import("jszip");
  const zip = await JSZipLib.loadAsync(bytes);
  const signature = await verifyArchiveSignature(
    zip,
    opts.manifestSignerId,
    opts.resolveKey ?? importEnrolledSignerKey,
  );
  assertInstallableSignature(signature, opts.allowUnsigned ?? false);
  const signerId = signature.verifiedSignerId ?? null;
  if (!signerId || isEnrolledFirstPartySigner(signerId) || !signature.verifiedKey) {
    return { sha256, signerId };
  }
  const spki = new Uint8Array(await crypto.subtle.exportKey("spki", signature.verifiedKey));
  let binary = "";
  for (const b of spki) binary += String.fromCharCode(b);
  return { sha256, signerId, signerSpkiBase64: btoa(binary) };
}

/**
 * The mount-time resolver for a pin: a first-party signer id resolves only to
 * its compiled-in key, never to a recorded one; any other id resolves to the
 * SPKI recorded at install, and only for the pinned signer.
 */
export function pinnedSignerResolver(pin: ArchivePin): SignerKeyResolver {
  return async (signerId) => {
    if (isEnrolledFirstPartySigner(signerId)) return importEnrolledSignerKey(signerId);
    if (signerId !== pin.signerId || !pin.signerSpkiBase64) return null;
    return importSpkiVerifyKey(pin.signerSpkiBase64);
  };
}

/**
 * Open an archive fetched for a mount, refusing it unless it is the pinned
 * archive and still verifies under the pinned signer. A signed-at-install
 * archive that is now unsigned or signed by someone else is refused.
 */
export async function openPinnedArchive(
  bytes: Uint8Array,
  pin: ArchivePin,
  resolveKey: SignerKeyResolver = pinnedSignerResolver(pin),
): Promise<JSZip> {
  if ((await sha256Hex(bytes)) !== pin.sha256) {
    throw new Error("archive changed since it was installed; reinstall the plugin to accept it");
  }
  // jszip is loaded on first use so it stays out of every route's first-load bundle.
  const { default: JSZipLib } = await import("jszip");
  const zip = await JSZipLib.loadAsync(bytes);
  const signature = await verifyArchiveSignature(zip, pin.signerId, resolveKey);
  if (signature.state === "invalid") {
    throw new Error(`archive signature did not verify: ${signature.reason ?? "unknown reason"}`);
  }
  return zip;
}

/**
 * A throwaway Ed25519 signer for tests: signs an archive the way
 * `ados plugin sign` does (canonical payload hash, two-line `SIGNATURE`
 * entry) and exposes the public key as a node-enrolled signer.
 *
 * @license GPL-3.0-only
 */

import JSZip from "jszip";

import { canonicalPayloadHash, SIGNATURE_ENTRY } from "../../archive-signature";
import type { NodeSigner } from "../../node-signers";

function toBase64(bytes: ArrayBuffer): string {
  let binary = "";
  for (const b of new Uint8Array(bytes)) binary += String.fromCharCode(b);
  return btoa(binary);
}

export interface TestSigner {
  nodeSigner: NodeSigner;
  /** Return a copy of `archive` with a `SIGNATURE` entry from this key. */
  signArchive: (archive: Blob) => Promise<Blob>;
}

export async function makeSigner(signerId: string): Promise<TestSigner> {
  const pair = (await crypto.subtle.generateKey({ name: "Ed25519" }, true, [
    "sign",
    "verify",
  ])) as CryptoKeyPair;
  const spki = await crypto.subtle.exportKey("spki", pair.publicKey);
  return {
    nodeSigner: { signerId, spkiBase64: toBase64(spki), firstParty: false },
    signArchive: async (archive) => {
      const zip = await JSZip.loadAsync(archive);
      const hash = await canonicalPayloadHash(zip);
      const payload = new ArrayBuffer(hash.byteLength);
      new Uint8Array(payload).set(hash);
      const sig = await crypto.subtle.sign({ name: "Ed25519" }, pair.privateKey, payload);
      zip.file(SIGNATURE_ENTRY, `${signerId}\n${toBase64(sig)}\n`);
      const bytes = await zip.generateAsync({ type: "arraybuffer" });
      return new Blob([bytes], { type: "application/zip" });
    },
  };
}

/**
 * @license GPL-3.0-only
 *
 * Mission Control trusts the signing keys enrolled on the paired node, read
 * from its `GET /api/plugins/signers`, alongside the first-party keys.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import JSZip from "jszip";

import { verifyArchiveSignature } from "../archive-signature";
import {
  createSignerResolver,
  fetchNodeSigners,
  loadNodeSigners,
  NO_SIGNER_SOURCE,
} from "../node-signers";
import { makeSigner } from "./fixtures/test-signer";

const NODE = { baseUrl: "http://node.test:8080", apiKey: "k1" };

async function signedZip(signerId: string) {
  const signer = await makeSigner(signerId);
  const plain = new JSZip();
  plain.file("manifest.yaml", "id: com.example.fleet\nversion: 1.0.0\n");
  plain.file("gcs/plugin.bundle.js", "export const x = 1;");
  const blob = new Blob([await plain.generateAsync({ type: "arraybuffer" })]);
  const zip = await JSZip.loadAsync(await signer.signArchive(blob));
  return { signer, zip };
}

function stubSigners(signers: unknown[]) {
  const fetchMock = vi.fn(async () =>
    new Response(JSON.stringify({ signers }), { status: 200 }),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("fetchNodeSigners", () => {
  it("reads the node's signer list with its pairing key", async () => {
    const fetchMock = stubSigners([
      { signer_id: "fleet-2026-A", spki_base64: "AAAA", first_party: false },
    ]);
    expect(await fetchNodeSigners(NODE)).toEqual([
      { signerId: "fleet-2026-A", spkiBase64: "AAAA", firstParty: false },
    ]);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://node.test:8080/api/plugins/signers");
    expect((init.headers as Record<string, string>)["X-ADOS-Key"]).toBe("k1");
  });
});

describe("node signer trust", () => {
  it("verifies an archive signed by a key enrolled on the node", async () => {
    const { signer, zip } = await signedZip("fleet-2026-A");
    stubSigners([
      {
        signer_id: signer.nodeSigner.signerId,
        spki_base64: signer.nodeSigner.spkiBase64,
        first_party: false,
      },
    ]);
    const resolve = createSignerResolver(loadNodeSigners([NODE]));
    const result = await verifyArchiveSignature(zip, null, resolve);
    expect(result).toMatchObject({ state: "verified", verifiedSignerId: "fleet-2026-A" });
  });

  it("refuses the same archive when the node does not enrol that key", async () => {
    const { zip } = await signedZip("fleet-2026-A");
    const other = await makeSigner("other-2026-A");
    stubSigners([
      {
        signer_id: other.nodeSigner.signerId,
        spki_base64: other.nodeSigner.spkiBase64,
        first_party: false,
      },
    ]);
    const resolve = createSignerResolver(loadNodeSigners([NODE]));
    const result = await verifyArchiveSignature(zip, null, resolve);
    expect(result.state).toBe("invalid");
    expect(result.reason).toContain("not an enrolled");
  });

  it("never lets a node key stand in for a first-party signer id", async () => {
    const { signer, zip } = await signedZip("altnautica-2026-A");
    const resolve = createSignerResolver([
      { ...signer.nodeSigner, signerId: "altnautica-2026-A" },
    ]);
    const result = await verifyArchiveSignature(zip, null, resolve);
    expect(result.state).toBe("invalid");
  });

  it("asks for a connected node when none can answer", async () => {
    const { zip } = await signedZip("fleet-2026-A");
    const resolve = createSignerResolver(loadNodeSigners([]));
    const result = await verifyArchiveSignature(zip, null, resolve);
    expect(result).toEqual({ state: "invalid", reason: NO_SIGNER_SOURCE });
  });

  it("does not read the node for a first-party signer", async () => {
    const fetchMock = stubSigners([]);
    const resolve = createSignerResolver(loadNodeSigners([NODE]));
    expect(await resolve("altnautica-2026-A")).not.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("asks the nodes again after a failed lookup", async () => {
    const { signer, zip } = await signedZip("fleet-2026-A");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("down", { status: 503 })));
    const resolve = createSignerResolver(loadNodeSigners([NODE]));
    expect((await verifyArchiveSignature(zip, null, resolve)).reason).toBe(NO_SIGNER_SOURCE);
    stubSigners([
      {
        signer_id: signer.nodeSigner.signerId,
        spki_base64: signer.nodeSigner.spkiBase64,
        first_party: false,
      },
    ]);
    expect((await verifyArchiveSignature(zip, null, resolve)).state).toBe("verified");
  });

  it("tries every key two nodes enrol under the same signer id", async () => {
    const { signer, zip } = await signedZip("fleet-2026-A");
    const other = await makeSigner("fleet-2026-A");
    for (const order of [
      [other.nodeSigner, signer.nodeSigner],
      [signer.nodeSigner, other.nodeSigner],
    ]) {
      const result = await verifyArchiveSignature(zip, null, createSignerResolver(order));
      expect(result.state).toBe("verified");
    }
  });
});

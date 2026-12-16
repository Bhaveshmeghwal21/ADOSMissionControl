/**
 * Paired nodes ride in a backup only when the operator asks (they carry access
 * keys), and a restore merges them by device id without overwriting a node
 * this browser already holds a working key for.
 *
 * @license GPL-3.0-only
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  const mem = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    writable: true,
    value: {
      getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
      setItem: (k: string, v: string) => void mem.set(k, v),
      removeItem: (k: string) => void mem.delete(k),
      clear: () => mem.clear(),
      key: (i: number) => Array.from(mem.keys())[i] ?? null,
      get length() {
        return mem.size;
      },
    },
  });
});

const idb = new Map<string, unknown>();
vi.mock("idb-keyval", () => ({
  get: async (k: string) => idb.get(k),
  set: async (k: string, v: unknown) => {
    idb.set(k, v);
  },
  keys: async () => Array.from(idb.keys()),
}));

import { buildBackup } from "../exporter";
import { importBackup } from "../importer";
import { useLocalNodesStore, type LocalNode } from "@/stores/local-nodes-store";

function node(deviceId: string, over: Partial<LocalNode> = {}): LocalNode {
  return {
    deviceId,
    name: deviceId,
    hostname: "http://192.168.1.50:8080",
    apiKey: `key-${deviceId}`,
    profile: "drone",
    pairedAt: 1,
    ...over,
  };
}

async function asFile(blob: Blob): Promise<File> {
  return new File([await blob.arrayBuffer()], "backup.zip", { type: "application/zip" });
}

beforeEach(() => {
  idb.clear();
  useLocalNodesStore.setState({ nodes: [] });
});

describe("backup with paired nodes", () => {
  it("leaves nodes out unless asked", async () => {
    useLocalNodesStore.setState({ nodes: [node("a")] });
    const file = await asFile(await buildBackup());
    useLocalNodesStore.setState({ nodes: [] });

    const result = await importBackup(file);

    expect(result.nodesRestored).toBe(0);
    expect(useLocalNodesStore.getState().nodes).toEqual([]);
  });

  it("restores nodes by device id, keeping a key this browser already holds", async () => {
    useLocalNodesStore.setState({
      nodes: [
        node("a", { tailnetUrl: "https://drone-1.example-tailnet.ts.net" }),
        node("b", { apiKey: "old-key" }),
      ],
    });
    const file = await asFile(await buildBackup({ includeNodes: true }));
    // Here: `b` was re-paired since (new key), `a` is gone.
    useLocalNodesStore.setState({ nodes: [node("b", { apiKey: "new-key" })] });

    const result = await importBackup(file);

    expect(result.errors).toEqual([]);
    const byId = Object.fromEntries(
      useLocalNodesStore.getState().nodes.map((n) => [n.deviceId, n]),
    );
    expect(byId.a).toMatchObject({
      apiKey: "key-a",
      tailnetUrl: "https://drone-1.example-tailnet.ts.net",
    });
    expect(byId.b.apiKey).toBe("new-key");
    expect(result.nodesRestored).toBe(1);
  });
});

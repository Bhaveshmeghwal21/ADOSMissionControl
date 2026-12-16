/**
 * @license GPL-3.0-only
 *
 * Regression guard for the "removed drone instantly reconnects" bug. A node can
 * be present via several sources at once (a managed FC, a live agent
 * connection, a LAN credential, a node-registry presence entry). forgetNode
 * must clear EVERY source so the fleet projection cannot re-derive the card
 * from the registry: after the forget, the projection finds nothing and the
 * agent unpair was dispatched.
 */

import { describe, it, expect, beforeEach, vi } from "vitest";

// local-nodes-store is persisted; bind an in-memory localStorage before import.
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
      key: () => null,
      get length() {
        return mem.size;
      },
    },
  });
});

// The agent unpair POSTs to the network; stub it so the forget is hermetic and
// we can assert it was attempted for the LAN node. The fn is created inside
// vi.hoisted so the vi.mock factory (also hoisted) can close over it.
const { unpairLocalMock } = vi.hoisted(() => ({
  unpairLocalMock: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@/lib/agent/local-pair-client", async (importOriginal) => {
  const actual = await importOriginal<
    typeof import("@/lib/agent/local-pair-client")
  >();
  return { ...actual, unpairLocal: unpairLocalMock };
});

// drone-metadata-store persists to IndexedDB (unavailable in the test env);
// forgetNode only needs deleteProfile, so stub the store to keep the test
// hermetic and free of async persist noise.
const { deleteProfileMock } = vi.hoisted(() => ({
  deleteProfileMock: vi.fn(),
}));
vi.mock("@/stores/drone-metadata-store", () => ({
  useDroneMetadataStore: {
    getState: () => ({ deleteProfile: deleteProfileMock }),
  },
}));

import { forgetNode } from "../forget-node";
import { nodeIdForDevice } from "../node-id";
import { useLocalNodesStore, type LocalNode } from "@/stores/local-nodes-store";
import { usePairingStore } from "@/stores/pairing-store";
import { useCommandFleetStore } from "@/stores/command-fleet-store";
import { useNodeRegistryStore } from "@/stores/node-registry";
import { selectFleetDrones } from "@/stores/node-registry/select-fleet-drones";
import { useReconnectStore } from "@/stores/reconnect-store";

const LOCAL_DEV = "local-aaaa1111";

function seedLocalNode(): void {
  const node: LocalNode = {
    deviceId: LOCAL_DEV,
    name: "Bench Rig",
    hostname: "http://192.168.0.7:8080",
    apiKey: "lan-key",
    profile: "drone",
    pairedAt: 1,
  };
  useLocalNodesStore.setState({ nodes: [node] });
  // LAN presence in the registry (what LocalDroneBridge writes).
  useNodeRegistryStore.getState().upsertPresence(
    nodeIdForDevice(LOCAL_DEV),
    { deviceId: LOCAL_DEV, name: "Bench Rig", lastHeartbeat: Date.now() },
    "local",
  );
}

/** Re-run the pure projection exactly as the fleet projection does. */
function projectedIds(): string[] {
  const { nodes } = useNodeRegistryStore.getState();
  const { nodeStatuses } = useCommandFleetStore.getState();
  return selectFleetDrones({ nodes, nodeStatuses, now: Date.now() }).map(
    (d) => d.id,
  );
}

beforeEach(() => {
  unpairLocalMock.mockClear();
  useLocalNodesStore.setState({ nodes: [] });
  usePairingStore.getState().clear();
  useCommandFleetStore.getState().clear();
  useNodeRegistryStore.getState().clear();
});

describe("forgetNode", () => {
  it("forgets a LOCAL-paired node so the projection no longer derives it", async () => {
    seedLocalNode();
    const nodeId = nodeIdForDevice(LOCAL_DEV);
    expect(projectedIds()).toContain(nodeId);

    expect(await forgetNode(nodeId)).toEqual({ ok: true });

    // LAN credential gone, agent told to unpair, registry presence dropped.
    expect(useLocalNodesStore.getState().nodes).toHaveLength(0);
    expect(unpairLocalMock).toHaveBeenCalledTimes(1);
    expect(useNodeRegistryStore.getState().nodes[nodeId]).toBeUndefined();

    // The resurrector (the fleet projection re-deriving from the registry)
    // finds nothing: the row does not flash back.
    expect(projectedIds()).not.toContain(nodeId);
    expect(projectedIds()).toHaveLength(0);
  });

  it("keeps an unreachable LAN node paired and says so", async () => {
    seedLocalNode();
    const nodeId = nodeIdForDevice(LOCAL_DEV);
    unpairLocalMock.mockRejectedValueOnce(new Error("timeout"));

    expect(await forgetNode(nodeId)).toEqual({
      ok: false,
      reason: "agentUnreachable",
      message: "timeout",
    });
    // Nothing cleared: the credential and the fleet row survive.
    expect(useLocalNodesStore.getState().nodes).toHaveLength(1);
    expect(projectedIds()).toContain(nodeId);
  });

  it("forgets on this GCS only without asking the node", async () => {
    seedLocalNode();
    const nodeId = nodeIdForDevice(LOCAL_DEV);

    expect(await forgetNode(nodeId, { localOnly: true })).toEqual({ ok: true });
    expect(unpairLocalMock).not.toHaveBeenCalled();
    expect(useLocalNodesStore.getState().nodes).toHaveLength(0);
    expect(projectedIds()).not.toContain(nodeId);
  });

  it("does not throw when the node is unknown (idempotent)", async () => {
    await expect(forgetNode(nodeIdForDevice("ghost-9999"))).resolves.toEqual({ ok: true });
    expect(projectedIds()).toHaveLength(0);
  });

  it("stops a reconnect cycle even when the drone is between attempts", async () => {
    const nodeId = nodeIdForDevice("between-1");
    const cancelReconnect = vi.fn();
    const unbind = useReconnectStore.getState().bind({
      cancelReconnect,
      onStateChange: () => () => {},
    });
    try {
      await forgetNode(nodeId);
      expect(cancelReconnect).toHaveBeenCalledWith(nodeId);
    } finally {
      unbind();
    }
  });
});

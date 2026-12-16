/**
 * @module agent/forget-node
 * @description The ONE atomic "forget a node" action every remove / unpair /
 * delete surface routes through. A node can be present via several sources at
 * once — a managed FC, a live agent connection, a LAN `local-nodes-store`
 * credential, and a node-registry presence entry — and a removal that only
 * clears some of them lets the others resurrect the card. The fleet list is
 * derived from the node registry on read, so a node is gone from it only once
 * every registry presence source is dropped (step 5). The steps:
 *   - ask the node to release its pairing (unless forgetting locally only);
 *   - disconnect the live agent connection if it is this node (cancels polling);
 *   - intentionally remove any managed FC under this node id (so the
 *     unexpected-disconnect → auto-reconnect path does NOT fire);
 *   - forget the local credential;
 *   - drop the registry presence sources + the command-fleet status row so the
 *     projection re-run finds nothing.
 *
 * @license GPL-3.0-only
 */

import { useAgentConnectionStore } from "@/stores/agent-connection";
import { useDroneManager } from "@/stores/drone-manager";
import { useReconnectStore } from "@/stores/reconnect-store";
import { useDroneMetadataStore } from "@/stores/drone-metadata-store";
import { useLocalNodesStore } from "@/stores/local-nodes-store";
import { useCommandFleetStore } from "@/stores/command-fleet-store";
import { useNodeRegistryStore } from "@/stores/node-registry";
import { unpairLocal } from "@/lib/agent/local-pair-client";
import { deviceIdFromNodeId } from "@/lib/agent/node-id";

export interface ForgetNodeOptions {
  /** Forget on this GCS only: skip releasing the pairing on the node itself.
   * The operator chooses this after the node could not be reached. */
  localOnly?: boolean;
}

/** The outcome of a forget. `agentUnreachable`: the node could not release
 * its LAN pairing, and no local source was cleared. */
export type ForgetNodeResult =
  | { ok: true }
  | { ok: false; reason: "agentUnreachable"; message: string };

/**
 * Forget the node identified by the canonical `node:<deviceId>` id across every
 * store + the agent. Idempotent: a missing source is a no-op. A node
 * that cannot release its LAN pairing stops the forget (`agentUnreachable`)
 * unless the caller passes `localOnly`. Resolves once the local stores are
 * cleared, or with the reason nothing was cleared.
 */
export async function forgetNode(
  nodeId: string,
  options: ForgetNodeOptions = {},
): Promise<ForgetNodeResult> {
  const deviceId = deviceIdFromNodeId(nodeId);

  // 0. LAN: ask the node to release its pairing before anything is
  // cleared. Forgetting the credential while the node still holds the pairing
  // left the node paired to a GCS that no longer knows it, and the failure
  // was silent. The caller offers "forget on this GCS only" on failure.
  const localNode = deviceId
    ? useLocalNodesStore.getState().nodes.find((n) => n.deviceId === deviceId)
    : undefined;
  if (localNode && !options.localOnly) {
    try {
      await unpairLocal(localNode.hostname, localNode.apiKey);
    } catch (err) {
      return {
        ok: false,
        reason: "agentUnreachable",
        message: err instanceof Error ? err.message : String(err),
      };
    }
  }

  // 2. Disconnect the live agent connection if it is focused on this node, so
  // the poll loop stops and the agent stores reset. `nodeDeviceId` is the
  // device id the active connection was opened under.
  const conn = useAgentConnectionStore.getState();
  if (deviceId && conn.nodeDeviceId === deviceId) {
    conn.disconnect();
  }

  // 3. Stop any reconnect cycle for this node, then intentionally remove any
  // managed FC under it. The cancel is unconditional: between attempts the
  // drone is not in the manager, but its cycle would re-add it. The FC id IS
  // the node id for an agent-attached FC (`node:<deviceId>`).
  useReconnectStore.getState().cancel(nodeId);
  const mgr = useDroneManager.getState();
  if (mgr.drones.has(nodeId)) {
    mgr.disconnectDrone(nodeId);
  }

  // Forget any per-node display metadata (name override, etc.).
  useDroneMetadataStore.getState().deleteProfile(nodeId);

  // 4. LAN: forget the local credential (the node released it above, or the
  // operator chose to forget on this GCS only).
  if (deviceId && localNode) {
    useLocalNodesStore.getState().removeNode(deviceId);
  }

  // 5. Registry: drop BOTH presence sources + the command-fleet status row NOW,
  // so the fleet projection finds nothing and the card does not
  // flash back. dropPresence GCs the registry entry once it has no presence
  // source and no attached FC (already detached in step 3).
  const registry = useNodeRegistryStore.getState();
  registry.dropPresence(nodeId, "local");
  registry.dropPresence(nodeId, "cloud");
  if (deviceId) {
    const fleet = useCommandFleetStore.getState();
    fleet.removeNodeStatuses([deviceId]);
    fleet.clearTelemetry([deviceId]);
  }
  return { ok: true };
}

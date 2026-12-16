/**
 * @module useFleetNodes
 * @description THE single fleet-membership hook: the browser-local paired
 * nodes (plus the simulated roster in demo mode) UNION the live direct-connect
 * flight controllers (USB / serial / TCP / BT / WS) that a connection panel
 * opened but that no agent represents. A direct FC has no pairing identity, so
 * it appears only while its transport is open (it is removed on disconnect).
 * The sidebar, the grid, and the "N nodes" count all read this one hook, so a
 * directly-connected board shows up in the fleet the same as a paired agent.
 * @license GPL-3.0-only
 */

import { useMemo } from "react";
import { useLocalNodesStore, type LocalNode } from "@/stores/local-nodes-store";
import { useDemoFleetStore, type DemoFleetAgent } from "@/stores/demo-fleet-store";
import {
  useCommandFleetStore,
  type CommandNodeStatus,
} from "@/stores/command-fleet-store";
import { useDroneManager, type ManagedDrone } from "@/stores/drone-manager";
import { useNodeRegistryStore, type NodeEntry } from "@/stores/node-registry";
import { nodeIdForDevice } from "@/lib/agent/node-id";
import type { NodeProfile } from "@/lib/nodes/node-profile";

export interface FleetNodeEntry {
  /** Selection id: `node:<deviceId>` for a paired, demo or relayed node, the
   * drone-manager id for a direct FC. */
  _id: string;
  deviceId: string;
  name: string;
  /** Pairing key for the node's agent ("" when none is stored). */
  apiKey: string;
  agentVersion?: string;
  board?: string;
  tier?: number;
  os?: string;
  mdnsHost?: string;
  lastIp?: string;
  lastSeen?: number;
  fcConnected?: boolean;
  pairedAt: number;
  /** Wire-contract profile of this node. */
  profile: NodeProfile;
  /** Ground-station role when applicable. */
  role?: "direct" | "relay" | "receiver" | null;
  /** True when this entry is browser-local (paired from this browser). */
  isLocal: boolean;
  /** FC protocol family the agent identified ("betaflight" / "inav" for an
   * MSP FC), sourced from the live command-fleet status. Lets the sidebar
   * read a reachable MSP FC as connected even though it never sets
   * fcConnected. Undefined until a live status carries it. */
  fcVariant?: string;
  /** Canonical FC firmware family ("ardupilot" / "px4" / "betaflight" /
   * "inav" / "unknown") from the live command-fleet status. */
  fcFirmware?: string;
  /** Short airframe label (Copter/Plane/VTOL/…) for the flavor badge. */
  frameType?: string;
  /** True when the FC transport is open (live command-fleet status). With an
   * MSP fcVariant this is the honest "reachable MSP FC" signal. */
  transportOpen?: boolean;
  /** True when this row is a live direct-connect flight controller (USB /
   * serial / TCP / BT / WS) with no agent or pairing identity — a transient
   * connection, present only while its transport is open. Drives always-live
   * freshness and a disconnect-on-forget in the sidebar. */
  isDirectFc?: boolean;
  /** The `node:<deviceId>` id of the ground node this drone is linked through
   * over WFB, when it is (also) enrolled transitively. Drives the "linked via
   * WFB through <node>" provenance. Undefined on a directly-reached node. */
  reachedVia?: string;
  /** True only when this row is enrolled SOLELY through a relay (no direct
   * reach). A drone that is also paired directly keeps `reachedVia` as secondary
   * provenance but reads `isRelayed: false` — its direct link is the primary
   * reach the UX shows. */
  isRelayed?: boolean;
}

/**
 * Fold the live command-fleet status (keyed by deviceId) onto a merged node
 * entry. The pairing / local-node stores carry only the pair-time
 * `fcConnected`; the live LAN-poll and cloud bridges publish the fresher FC
 * truth (fcConnected + the MSP variant/firmware + transport-open) into the
 * command-fleet store. Preferring the live value here is what lets the sidebar
 * badge a reachable MSP FC (which never sets fcConnected) as connected. Pure;
 * exported for unit tests.
 */
export function enrichNodeWithLiveFc(
  node: FleetNodeEntry,
  status: CommandNodeStatus | undefined,
): FleetNodeEntry {
  if (!status) return node;
  return {
    ...node,
    fcConnected: status.fcConnected ?? node.fcConnected,
    fcVariant: status.fcVariant ?? node.fcVariant,
    fcFirmware: status.fcFirmware ?? node.fcFirmware,
    frameType: status.frameType ?? node.frameType,
    transportOpen: status.transportOpen ?? node.transportOpen,
    board: status.boardName ?? node.board,
    tier: status.boardTier ?? node.tier,
  };
}

function adaptLocal(n: LocalNode): FleetNodeEntry {
  return {
    _id: nodeIdForDevice(n.deviceId),
    deviceId: n.deviceId,
    name: n.name,
    apiKey: n.apiKey,
    agentVersion: n.version,
    board: n.board,
    mdnsHost: n.mdnsHost,
    lastSeen: n.lastSeenAt,
    pairedAt: n.pairedAt,
    profile: n.profile,
    role: n.role,
    isLocal: true,
  };
}

function adaptDemo(d: DemoFleetAgent): FleetNodeEntry {
  return {
    ...d,
    _id: nodeIdForDevice(d.deviceId),
    apiKey: "demo",
    profile: d.profile ?? "unknown",
    isLocal: false,
  };
}

/** Pure merge function exposed for unit tests: the demo roster (empty in a
 * real session) and the local nodes, a local node winning a shared deviceId.
 * The result is sorted by pairedAt ascending. */
export function mergeFleetNodes(
  demoAgents: readonly DemoFleetAgent[],
  localNodes: readonly LocalNode[],
): FleetNodeEntry[] {
  const localById = new Set(localNodes.map((n) => n.deviceId));
  const demo = demoAgents.filter((d) => !localById.has(d.deviceId)).map(adaptDemo);
  return [...demo, ...localNodes.map(adaptLocal)].sort((a, b) => a.pairedAt - b.pairedAt);
}

/**
 * Adapt a live direct-connect managed FC (one that owns its fleet row — a USB /
 * serial / TCP / BT / WS connection with no agent identity) into the sidebar
 * FleetNodeEntry shape. Its `_id` IS its drone-manager id (== the
 * `selectedDroneId`), so selection highlight + click reconcile with no id
 * translation. It carries no LAN credentials (apiKey / mdnsHost), and
 * `deviceId` is set to the same id so personalization / search / grid keys stay
 * unique (there is no status keyed by it). `isDirectFc` marks it
 * live-by-presence. Pure; exported for unit tests.
 */
export function adaptDirectFc(d: ManagedDrone): FleetNodeEntry {
  const connected = d.protocol.isConnected;
  const fw = d.vehicleInfo.firmwareType;
  return {
    _id: d.id,
    deviceId: d.id,
    name: d.name,
    apiKey: "",
    agentVersion: undefined,
    board: undefined,
    tier: undefined,
    os: undefined,
    mdnsHost: undefined,
    lastIp: undefined,
    lastSeen: d.connectedAt,
    fcConnected: connected,
    pairedAt: d.connectedAt,
    profile: "drone",
    role: null,
    isLocal: false,
    isDirectFc: true,
    fcFirmware: fw,
    frameType: d.vehicleInfo.vehicleClass,
    transportOpen: connected,
  };
}

/** Pure union of persistent paired identities + live direct-connect FCs.
 * Exported for unit tests. */
export function mergeFleetWithDirectFcs(
  paired: FleetNodeEntry[],
  managed: Iterable<ManagedDrone>,
): FleetNodeEntry[] {
  const pairedIds = new Set(paired.map((p) => p._id));
  const directFcs: FleetNodeEntry[] = [];
  for (const d of managed) {
    // An agent-attached FC (ownsFleetRow=false) is already represented by its
    // agent's paired row; only a direct connection that owns its own row needs
    // a synthetic fleet entry here.
    if (!d.ownsFleetRow) continue;
    // Never double-render: a paired row already owning this id (e.g. a
    // mis-tagged agent FC) wins; skip the synthetic entry so the id stays
    // unique (no duplicate row, no duplicate React key).
    if (pairedIds.has(d.id)) continue;
    directFcs.push(adaptDirectFc(d));
  }
  return directFcs.length === 0 ? paired : [...paired, ...directFcs];
}

/**
 * Adapt a `"relayed"` node-registry entry (a WFB-linked drone reached only
 * through a ground node — no direct pairing) into the sidebar shape. Its `_id`
 * is the canonical `node:<deviceId>`, so a later direct pair of the same drone
 * mints the identical id and the two collapse to one row. It carries no LAN
 * credentials (its only reach is through the ground node), and `reachedVia`
 * names that hop. Pure; exported for unit tests.
 */
export function adaptRelayed(entry: NodeEntry): FleetNodeEntry {
  const { deviceId, name, reachedVia, lastHeartbeat, profile } = entry.presence;
  return {
    _id: nodeIdForDevice(deviceId),
    deviceId,
    name: name || `Agent ${deviceId.slice(0, 8)}`,
    apiKey: "",
    agentVersion: undefined,
    board: undefined,
    tier: undefined,
    os: undefined,
    mdnsHost: undefined,
    lastIp: undefined,
    lastSeen: lastHeartbeat,
    fcConnected: undefined,
    pairedAt: lastHeartbeat,
    profile,
    role: null,
    isLocal: false,
    isDirectFc: false,
    reachedVia,
    isRelayed: true,
  };
}

/**
 * Fold the registry's `"relayed"` nodes into the fleet list. A relayed entry
 * whose deviceId is already a directly-reached row upgrades that row in place —
 * it carries `reachedVia` as secondary provenance but stays a direct row (the
 * canonical one-row-per-device dedup: one row, both reaches). A relayed-only
 * entry becomes its own row. Pure; exported for unit tests.
 */
export function mergeRelayedNodes(
  base: FleetNodeEntry[],
  registryNodes: Record<string, NodeEntry>,
): FleetNodeEntry[] {
  const relayed = Object.values(registryNodes).filter(
    (e) => e.presence.sources.includes("relayed") && e.presence.deviceId,
  );
  if (relayed.length === 0) return base;

  // Only an upgraded row is copied, so carrying reachedVia never mutates the
  // memoized inputs and every untouched row keeps its identity (memoised rows
  // downstream skip re-rendering).
  const result = base.slice();
  const indexByDeviceId = new Map(result.map((n, i) => [n.deviceId, i]));
  const extras: FleetNodeEntry[] = [];
  const takenDeviceIds = new Set(indexByDeviceId.keys());

  for (const e of relayed) {
    const deviceId = e.presence.deviceId;
    const idx = indexByDeviceId.get(deviceId);
    if (idx !== undefined) {
      // Upgrade in place: the direct row keeps the relay hop as provenance.
      if (result[idx].reachedVia !== e.presence.reachedVia) {
        result[idx] = { ...result[idx], reachedVia: e.presence.reachedVia };
      }
      continue;
    }
    if (takenDeviceIds.has(deviceId)) continue;
    takenDeviceIds.add(deviceId);
    extras.push(adaptRelayed(e));
  }

  return extras.length === 0 ? result : [...result, ...extras];
}

/**
 * Per-row memo of {@link enrichNodeWithLiveFc}: the same base row with the
 * same live status object yields the same enriched object, so a heartbeat for
 * one node does not hand every other row a new identity.
 */
const enrichCache = new WeakMap<
  FleetNodeEntry,
  { status: CommandNodeStatus | undefined; out: FleetNodeEntry }
>();

function enrichStable(
  node: FleetNodeEntry,
  status: CommandNodeStatus | undefined,
): FleetNodeEntry {
  const hit = enrichCache.get(node);
  if (hit && hit.status === status) return hit.out;
  const out = enrichNodeWithLiveFc(node, status);
  enrichCache.set(node, { status, out });
  return out;
}

/**
 * Change signal for the registry's relayed nodes: only the fields the fleet
 * projection reads. A registry update that touches nothing here (telemetry
 * streaming for directly-reached nodes) leaves it unchanged, so consumers do
 * not re-render. Exported for unit tests.
 */
export function relayedSignature(registryNodes: Record<string, NodeEntry>): string {
  let sig = "";
  for (const e of Object.values(registryNodes)) {
    const p = e.presence;
    if (!p.deviceId || !p.sources.includes("relayed")) continue;
    sig += `${p.deviceId}|${p.name}|${p.reachedVia ?? ""}|${p.lastHeartbeat}|${p.profile}\n`;
  }
  return sig;
}

export function useFleetNodes(): FleetNodeEntry[] {
  const demoAgents = useDemoFleetStore((s) => s.agents);
  const localNodes = useLocalNodesStore((s) => s.nodes);
  const nodeStatuses = useCommandFleetStore((s) => s.nodeStatuses);
  const managed = useDroneManager((s) => s.drones);
  const relayedKey = useNodeRegistryStore((s) => relayedSignature(s.nodes));

  const merged = useMemo(
    () => mergeFleetNodes(demoAgents, localNodes),
    [demoAgents, localNodes],
  );

  const paired = useMemo(
    () => merged.map((n) => enrichStable(n, nodeStatuses[n.deviceId])),
    [merged, nodeStatuses],
  );

  const withDirect = useMemo(
    () => mergeFleetWithDirectFcs(paired, managed.values()),
    [paired, managed],
  );

  // Fold in the registry's relayed nodes (a WFB-linked drone reached through a
  // paired ground node). A relayed drone that is also paired directly upgrades
  // its direct row in place; a relayed-only drone becomes its own row. The
  // relayed signature is the change signal, so the registry is read here.
  return useMemo(() => {
    if (relayedKey === "") return withDirect;
    return mergeRelayedNodes(withDirect, useNodeRegistryStore.getState().nodes).map((n) =>
      n.isRelayed ? enrichStable(n, nodeStatuses[n.deviceId]) : n,
    );
  }, [withDirect, relayedKey, nodeStatuses]);
}

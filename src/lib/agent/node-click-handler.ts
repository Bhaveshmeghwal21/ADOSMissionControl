/**
 * @module nodeClickHandler
 * @description One canonical "connect a node" path shared by the node
 * sidebar list, the collapsed icon rail, and the post-pair handoff.
 *
 * `connectLocalNode` is the single entry point for browser-local
 * (LAN-paired) nodes: it resolves the hostname + apiKey from the
 * local-nodes store (never from caller args, which are empty right
 * after pairing) and selects the fleet row. On HTTPS the browser blocks
 * mixed-content fetches to ``http://*.local``, so the page says it cannot
 * reach the node; on HTTP origins the direct REST path is used. `selectNode`
 * routes local nodes through it and dials a node reached only over another
 * node's radio through that ground station's relay-proxy route — or, when
 * the ground station is not paired here, says so rather than opening a
 * connection that can never answer.
 * @license GPL-3.0-only
 */

import { useAgentConnectionStore } from "@/stores/agent-connection";
import { useLocalNodesStore } from "@/stores/local-nodes-store";
import { usePairingStore } from "@/stores/pairing-store";
import { isDemoMode } from "@/lib/utils";
import { nodeIdForDevice } from "@/lib/agent/node-id";
import type { FleetNodeEntry } from "@/hooks/use-fleet-nodes";
import {
  relayProxyBaseUrl,
  resolveRelayReach,
} from "@/lib/nodes/relay-reach";
import { lanBlockedOnSecurePage } from "@/lib/nodes/local-reach";
import { SECURE_PAGE_LAN_MESSAGE, targetRoute } from "@/lib/nodes/target-reach";

/**
 * What selecting a node achieved.
 *  - `connected`: the node's agent answered.
 *  - `failed`: a connect was attempted and did not reach the agent; worth
 *    retrying.
 *  - `blocked`: nothing can reach the agent from here until something changes
 *    (missing LAN credentials, an unpaired relaying ground station, an HTTPS
 *    page, a box that is no longer our agent). The reason is in
 *    `connectionError` / `stalePairing`.
 */
export type NodeConnectOutcome = "connected" | "failed" | "blocked";

/** Judge a LAN or relay connect that has settled. */
function settledOutcome(): NodeConnectOutcome {
  const s = useAgentConnectionStore.getState();
  if (s.connected) return "connected";
  if (s.stalePairing) return "blocked";
  return "failed";
}

interface SelectNodeOpts {
  /** Switch the page into single-agent view. */
  onFocusAgent: () => void;
  /** Optional callback fired when the connect cannot proceed. */
  onError?: (message: string) => void;
}

/**
 * Connect a browser-local (LAN-paired) node by deviceId. The hostname
 * and apiKey are read from the local-nodes store rather than passed in,
 * because the post-pair handoff forwards only the deviceId (the
 * credentials are already persisted by the pair flow). Selects the
 * `local:<deviceId>` fleet row, tears down any prior connection, then
 * connects via the direct LAN REST path on HTTP. On HTTPS it reports that
 * the page cannot reach it. This is the one place local-node connection
 * logic lives.
 */
export async function connectLocalNode(
  deviceId: string,
  opts: SelectNodeOpts,
): Promise<NodeConnectOutcome> {
  const conn = useAgentConnectionStore.getState();
  // The canonical selection id is `node:<deviceId>` (see node-id + the registry
  // projection).
  usePairingStore.getState().selectPairedDrone(nodeIdForDevice(deviceId));
  opts.onFocusAgent();
  // connect() mutates agentUrl / apiKey without an atomic transition, so tear
  // down any prior connection first.
  conn.disconnect();

  // A secure page reaches the node only through an https base (its Tailscale
  // address), a loopback base, or a Local Network Access target; with none of
  // those, say so instead of timing out.
  if (lanBlockedOnSecurePage(deviceId)) {
    useAgentConnectionStore.setState({ connectionError: SECURE_PAGE_LAN_MESSAGE });
    opts.onError?.("lan_blocked_by_https");
    return "blocked";
  }

  const local = useLocalNodesStore
    .getState()
    .nodes.find((n) => n.deviceId === deviceId);
  if (!local?.hostname || !local.apiKey) {
    // Surface the real reason instead of a misleading timeout later.
    useAgentConnectionStore.setState({
      connectionError:
        "Missing LAN credentials for this node. Re-pair it from the Add-a-Node card.",
    });
    opts.onError?.("missing_lan_credentials");
    return "blocked";
  }
  // Pass the deviceId so nodeDeviceId is set synchronously: the FC's MAVLink
  // session then reconciles to this node's local-<deviceId> card instead of
  // racing to a standalone agent-<timestamp> row.
  await conn.connect(local.hostname, local.apiKey, deviceId);
  return settledOutcome();
}

export async function selectNode(
  node: FleetNodeEntry,
  opts: SelectNodeOpts,
): Promise<NodeConnectOutcome> {
  if (node.isLocal) {
    return connectLocalNode(node.deviceId, opts);
  }
  const conn = useAgentConnectionStore.getState();
  usePairingStore.getState().selectPairedDrone(node._id);
  opts.onFocusAgent();
  // Selecting always tears down the prior node's connection, whether or not a
  // new one can be opened, so the panel never shows the previous node's agent.
  conn.disconnect();

  // A node enrolled solely through another node's radio relay was never
  // paired with the GCS at all, so there is no identity of its own to dial. What there IS, when the ground
  // station it hangs off is LAN-paired on this browser, is that ground
  // station's relay-proxy route: an AgentClient pointed at
  // `<groundStation>/api/v1/ground-station/relay-proxy/<peerDeviceId>` reaches
  // this drone's own HTTP API over the radio, so every agent surface reads the
  // drone's real data. Checked directly off `node.isRelayed` (not through the
  // command lane resolver) so this decision never drifts with what the
  // resolver reports once a live session exists.
  //
  // `RelayedMavlinkBridge` opens the FC link in the background, independent of
  // selection, so the relay connect deliberately skips the `mavlinkUrl`
  // derivation (`{ relay: true }`) — that URL would name the ground station.
  if (node.isRelayed) {
    const reach = resolveRelayReach({
      agentDeviceId: null,
      reachedVia: node.reachedVia,
      droneDeviceId: node.deviceId,
    });
    // The relay-proxy route lives at the ground station's base URL. A plain
    // HTTP ground station the page cannot reach (secure page, no Local
    // Network Access) blocks it before a request leaves the browser. Say
    // that, rather than a generic timeout that reads as an unreachable drone.
    if (reach && targetRoute(relayProxyBaseUrl(reach)) === "blocked") {
      useAgentConnectionStore.setState({
        connectionError: SECURE_PAGE_LAN_MESSAGE,
      });
      opts.onError?.("relay_blocked_by_https");
      return "blocked";
    }
    if (reach) {
      await conn.connect(
        relayProxyBaseUrl(reach),
        reach.apiKey,
        node.deviceId,
        { relay: true },
      );
      return settledOutcome();
    }
    const message =
      "This node is reached through another node's radio relay, and that ground station is not paired on this browser. Pair the ground station from the Add-a-Node card to reach this drone's agent.";
    useAgentConnectionStore.setState({ connectionError: message });
    opts.onError?.("relay_only");
    return "blocked";
  }

  // A simulated node: the demo's mock agent answers for every one of them.
  if (isDemoMode()) {
    await conn.connect("mock://demo", "demo", node.deviceId);
    return settledOutcome();
  }
  const message = "This node has no pairing on this browser. Pair it from the Add-a-Node card.";
  useAgentConnectionStore.setState({ connectionError: message });
  opts.onError?.("not_paired");
  return "blocked";
}

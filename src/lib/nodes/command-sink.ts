"use client";

/**
 * Per-node command sink: the command surface for a fleet node the GCS holds no
 * live flight-controller connection to.
 *
 * The connection-backed path can only ever command the one node whose protocol
 * is open. A fleet-operations surface needs to command a node that is not the
 * focused one, so this module resolves, for a given node, the transport that
 * can actually carry a command to it and wraps that transport in the same nine
 * methods a skill drives.
 *
 * Two agent transports, one destination: the LAN transport posts to the
 * agent's command route directly, and the relay-proxy transport posts to it
 * through a ground station's radio lane. So one command map covers both, and
 * the vocabulary a node accepts is the same however it is reached. Both wait
 * for the vehicle's own acknowledgement, so their result is the vehicle's
 * answer — the relay simply spends a radio hop getting there.
 *
 * A command with no equivalent on the agent's route is refused with a failed
 * result naming the gap. It is never silently dropped and never reported as
 * having worked.
 *
 * @module nodes/command-sink
 * @license GPL-3.0-only
 */

import type { CommandResult } from "@/lib/protocol/types";
import type { SkillProtocol } from "@/lib/skills";
import type { AgentCommandName } from "@/lib/agent/agent-client/system";
import { resolveLocalAgentForDrone } from "@/lib/agent/resolve-agent";
import { resolveDirectFcProtocol } from "@/lib/nodes/direct-fc-protocol";
import type { AgentModeFirmware } from "@/lib/agent/agent-mode-names";
import {
  NO_MAV_RESULT,
  dispatchOverLan,
  errorMessage,
  failed,
  makeDirectFcSink,
  makeSink,
  pageOriginIsHttps,
} from "@/lib/nodes/command-lanes";
import { resolveRelayedCommandReach } from "@/lib/nodes/relayed-command-reach";
import { isTailnetBase } from "@/lib/nodes/tailnet-host";
import { targetRoute } from "@/lib/nodes/target-reach";

/** The node fields a sink needs. A fleet node entry satisfies this. */
export interface CommandTargetNode {
  /** The agent's device id — the key for LAN credentials. */
  deviceId: string;
  /** True for a directly-connected flight controller with no agent behind it. */
  isDirectFc?: boolean;
  /**
   * True when the node is enrolled SOLELY through a ground node's WFB relay —
   * the GCS never paired with it directly. The radio is its only path, and that
   * path does carry commands: `reachedVia` names the ground station whose
   * relay-proxy route forwards them to this drone's own agent.
   */
  isRelayed?: boolean;
  /**
   * The `node:<deviceId>` id of the ground node this drone is linked through
   * over WFB. It is the near end of the radio lane — without it the relay has
   * no addressable station to route a command through.
   */
  readonly reachedVia?: string;
}

/** How a command reaches a node. */
export type NodeCommandTransport = "lan" | "tailnet" | "direct-fc" | "relay-proxy";

/**
 * Why no transport could carry a command to a node. Each value names something
 * the operator can act on, so a disabled control can say why rather than just
 * being dead.
 */
export type NodeCommandBlockedReason =
  /**
   * A directly-connected FC that is not currently driveable — its live protocol
   * is gone (a transient state). A connected direct FC is NOT blocked: it is
   * commanded through its own live flight-controller link, so this reason
   * appears only while that link is down.
   */
  | "direct-fc"
  /**
   * The node is reached only through a ground node's WFB radio relay, and that
   * ground station is not paired in this browser — so the GCS holds no near end
   * for the radio lane and nothing can carry a command. Distinct from an
   * unpaired node: the fix is to pair the ground station, not this drone.
   */
  | "relay-only"
  /** LAN credentials exist but the page origin blocks a plain-HTTP request. */
  | "lan-blocked-by-https"
  /** No LAN credentials for the node in this browser. */
  | "not-paired";

/**
 * A resolved command surface for one node. Implements the same nine methods a
 * skill drives, so it drops straight into a skill context.
 */
export interface NodeCommandSink extends SkillProtocol {
  /** Which transport carries commands to this node. */
  readonly transport: NodeCommandTransport;
  /**
   * True when a result carries the vehicle's own acknowledgement.
   */
  readonly reportsVehicleAck: boolean;
  /** Whether this transport can carry `method` at all. */
  supports(method: keyof SkillProtocol): boolean;
}

/** The outcome of resolving a node's command transport. */
export type NodeCommandReach =
  | { readonly sink: NodeCommandSink; readonly blockedReason?: undefined }
  | { readonly sink: null; readonly blockedReason: NodeCommandBlockedReason };

/** Applies a command to a simulated (demo) node. */
export type SimulatedCommandDispatch = (
  deviceId: string,
  cmd: AgentCommandName,
  args: unknown[],
) => Promise<void>;

export interface NodeCommandSinkOptions {
  /** Demo mode only: the simulated fleet's command handler, so every board
   * control is exercisable offline. */
  simulate?: SimulatedCommandDispatch | null;
  /**
   * Whether the page is served over HTTPS, which blocks a plain-HTTP request to
   * a LAN agent. Defaults to the live page origin; pass it explicitly when the
   * caller has already resolved it.
   */
  originIsHttps?: boolean;
  /**
   * The firmware the agent identified on the node's vehicle. An agent lane's
   * mode command sends that firmware's name for a mode, and refuses a mode the
   * agent's table has no equivalent for. Without it the mode name is sent as
   * is and the agent decides.
   */
  agentFirmware?: AgentModeFirmware | null;
}

/**
 * Resolve how commands reach `node`, preferring the LAN transport because it
 * reports the vehicle's own acknowledgement. Returns the reason nothing could
 * be resolved so a surface can disable its controls with an honest cause.
 */
export function resolveNodeCommandReach(
  node: CommandTargetNode,
  options: NodeCommandSinkOptions = {},
): NodeCommandReach {
  if (node.isDirectFc) {
    // A directly-connected FC has no agent lane, but its own live protocol is a
    // reach: drive it through that link so a plugged-in FC is commandable from a
    // fleet surface, with the vehicle's own answer. Only when the link is gone
    // does it fall back to the honest "no reach" state.
    const liveFc = resolveDirectFcProtocol(node.deviceId);
    if (liveFc) {
      return { sink: makeDirectFcSink(liveFc, node.deviceId) };
    }
    return { sink: null, blockedReason: "direct-fc" };
  }

  if (node.isRelayed) return resolveRelayedCommandReach(node, options);

  const originIsHttps = options.originIsHttps ?? pageOriginIsHttps();
  const lanAgent = resolveLocalAgentForDrone(node.deviceId);

  // The lane exists when this page can reach the node's base: always on a
  // plain page, and on a secure page for an https (Tailscale), loopback or
  // Local Network Access base.
  if (lanAgent && targetRoute(lanAgent.agentUrl, { pageSecure: originIsHttps }) !== "blocked") {
    return {
      sink: makeSink(isTailnetBase(lanAgent.agentUrl) ? "tailnet" : "lan", true, options.agentFirmware, (cmd, args) =>
        dispatchOverLan(lanAgent, cmd, args),
      ),
    };
  }

  const simulate = options.simulate;
  if (simulate) {
    return {
      sink: makeSink("lan", true, options.agentFirmware, async (cmd, args) => {
        try {
          await simulate(node.deviceId, cmd, args);
          return { success: true, resultCode: NO_MAV_RESULT, message: "Simulated" };
        } catch (error) {
          return failed(errorMessage(error));
        }
      }),
    };
  }

  if (lanAgent) {
    // The only way to hold LAN credentials and still be here is a secure page
    // with no base it can reach.
    return { sink: null, blockedReason: "lan-blocked-by-https" };
  }
  return { sink: null, blockedReason: "not-paired" };
}

/**
 * The command surface for `node`, or null when no transport can reach it. Use
 * {@link resolveNodeCommandReach} when the caller also needs the reason.
 */
export function resolveNodeCommandSink(
  node: CommandTargetNode,
  options: NodeCommandSinkOptions = {},
): NodeCommandSink | null {
  return resolveNodeCommandReach(node, options).sink;
}

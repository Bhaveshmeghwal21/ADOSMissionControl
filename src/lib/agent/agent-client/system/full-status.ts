/**
 * @module agent/agent-client/system
 * @description Consolidated /api/status/full fetch and liveness normalisation.
 * @license GPL-3.0-only
 */

import { AGENT_ROUTES, type StatusFull } from "../../agent-api.generated";
import type { FcSource, LanStatusFull, SnakeFcLiveness } from "../../types";
import { agentRequest, type RequestContext } from "../transport";

/**
 * The agent's status routes emit the FC-liveness detail in camelCase
 * (`transportOpen` / `mavlinkAlive` / `heartbeatAgeS` / `fcSource` /
 * `fcLinkHint` / `fcFirmware` / `fcVariant` / `fcReachable` /
 * `fcCommandDownGated`), while the rest of the GCS reads these as snake_case
 * off `AgentStatus` / `LanStatusFull`. Map them at the LAN boundary so the gated
 * MAVLink truth and the FC-link hint reach the LAN-direct render path. A field
 * of the wrong type stays undefined. Returns just these fields so callers
 * spread it over the source object.
 */
export function snakeLivenessPatch(status: object): SnakeFcLiveness {
  const raw = status as Readonly<Record<string, unknown>>;
  const bool = (v: unknown) => (typeof v === "boolean" ? v : undefined);
  const str = (v: unknown) => (typeof v === "string" ? v : undefined);
  const hb = raw.heartbeatAgeS;
  return {
    transport_open: bool(raw.transportOpen),
    mavlink_alive: bool(raw.mavlinkAlive),
    heartbeat_age_s: hb === null || typeof hb === "number" ? hb : undefined,
    fc_source: str(raw.fcSource) as FcSource | undefined,
    fc_link_hint: str(raw.fcLinkHint),
    fc_firmware: str(raw.fcFirmware),
    // The protocol family and the agent's own connected-or-reachable verdict.
    // Without these a healthy MSP flight controller (which never emits the
    // MAVLink heartbeat `fc_connected` gates on) reads as absent on the
    // LAN-direct path, and the FC surfaces claim "no flight controller".
    fc_variant: str(raw.fcVariant),
    fc_reachable: bool(raw.fcReachable),
    // Telemetry flows but GCS commands to the FC are dropped.
    fc_command_down_gated: bool(raw.fcCommandDownGated),
  };
}

/** Map the camelCase liveness on a `/api/status/full` response into the
 * snake_case the GCS reads, and read its `unknown` blocks through the
 * `LanStatusFull` narrowing. Exported for the LAN boundary + tests. */
export function normalizeFullStatusLiveness(full: StatusFull): LanStatusFull {
  return { ...(full as LanStatusFull), ...snakeLivenessPatch(full) };
}

/** Fetch all status data in a single request (`/api/status/full`). */
export async function getFullStatus(ctx: RequestContext): Promise<LanStatusFull> {
  const route = AGENT_ROUTES.getStatusFull;
  const full = await agentRequest(ctx, route.path, {
    schema: route.response,
    allowSchemaFallback: true,
  });
  return normalizeFullStatusLiveness(full);
}

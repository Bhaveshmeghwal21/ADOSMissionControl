/**
 * @module AgentCapabilities/Derivers
 * @description Per-field forward-permissive parsers for the agent-capabilities
 * heartbeat payload. Each helper accepts the raw payload and returns one
 * normalized value (or `undefined` when the agent omits the field, so the
 * caller can keep the prior state).
 *
 * Split out from `./normalizer` to keep that file focused on shape mapping
 * (cameras, vision, models, radio) and this file focused on small literal
 * parsers. No Zustand access, no side effects.
 *
 * @license GPL-3.0-only
 */

import type {
  AgentRole,
  ManualConnectionUrls,
  WfbFailoverState,
} from "./types";
import { parseNodeProfile, type NodeProfile } from "@/lib/nodes/node-profile";

/** Extract setup-wizard state. Accepts snake_case or camelCase. */
export function deriveSetupState(caps: unknown): string | undefined {
  const rawSetup =
    (caps as { setupState?: unknown }).setupState ??
    (caps as { setup_state?: unknown }).setup_state;
  return typeof rawSetup === "string" ? rawSetup : undefined;
}

/** Extract profile-source provenance. Accepts snake_case or camelCase. */
export function deriveProfileSource(caps: unknown): string | undefined {
  const rawProfileSource =
    (caps as { profileSource?: unknown }).profileSource ??
    (caps as { profile_source?: unknown }).profile_source;
  return typeof rawProfileSource === "string" ? rawProfileSource : undefined;
}

/**
 * Read the wire-level profile (`profile` or `node_profile`, either spelling).
 * Undefined when the payload does not carry it (a partial capability payload),
 * so the merge step keeps the prior value; a profile this build does not know
 * reads as "unknown" rather than being clamped onto a known one.
 */
export function deriveProfile(caps: unknown): NodeProfile | undefined {
  if (!caps || typeof caps !== "object") return undefined;
  const raw =
    ("profile" in caps ? caps.profile : undefined) ??
    ("node_profile" in caps ? caps.node_profile : undefined);
  if (raw === undefined || raw === null || raw === "") return undefined;
  return parseNodeProfile(raw);
}

/**
 * Pull the ground-station role from the payload. Returns undefined when the
 * payload does not carry the field (a partial capability payload) so the
 * merge step keeps the prior value. Explicit null means "no role yet"; on
 * drones the agent emits null and we keep it null.
 *
 * `"unset"` is a real answer the ground-station REST contract defines — a box
 * that has been imaged but never had a role chosen. Dropping it here collapsed
 * it to `undefined`, which the merge reads as "keep prior", so a fresh ground
 * station resolved to role `null` forever and never reached the surface that
 * carries the "choose a role" guidance.
 */
export function deriveRole(caps: unknown): AgentRole | undefined {
  const rawRole = (caps as { role?: unknown }).role;
  if (
    rawRole === "direct" ||
    rawRole === "relay" ||
    rawRole === "receiver" ||
    rawRole === "unset"
  ) {
    return rawRole;
  }
  if (rawRole === null) return null;
  return undefined;
}

/** True when the value is a finite, non-negative integer count. */
function isCount(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v) && v >= 0;
}

/** Forward-permissive: undefined means "keep prior", a non-int means undefined. */
export function deriveVideoRestartAttempts(
  caps: unknown,
): number | undefined {
  const raw = (caps as { videoRestartAttempts?: unknown }).videoRestartAttempts;
  return isCount(raw) ? Math.floor(raw) : undefined;
}

/** Forward-permissive: undefined keeps prior, null explicitly clears. */
export function derivePairingCodeExpiresAt(
  caps: unknown,
): number | null | undefined {
  const raw = (caps as { pairingCodeExpiresAt?: unknown }).pairingCodeExpiresAt;
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) return raw;
  if (raw === null) return null;
  return undefined;
}

/**
 * Manual-connection URL block. Forward-permissive: undefined keeps the
 * prior value, a partial block is accepted as-is so the GCS can render
 * whichever fallbacks the agent currently advertises.
 */
export function deriveManualConnectionUrls(
  caps: unknown,
): ManualConnectionUrls | null | undefined {
  const raw = (caps as { manualConnectionUrls?: unknown }).manualConnectionUrls;
  if (raw === null) return null;
  if (!raw || typeof raw !== "object") return undefined;
  const m = raw as Record<string, unknown>;
  const pick = (v: unknown): string | null =>
    typeof v === "string" && v.length > 0 ? v : null;
  return {
    mavlinkTcp: pick(m.mavlinkTcp),
    mavlinkWs: pick(m.mavlinkWs),
    videoViewer: pick(m.videoViewer),
    videoWhep: pick(m.videoWhep),
  };
}

export function deriveCloudRelayUrl(caps: unknown): string | null | undefined {
  const raw = (caps as { cloudRelayUrl?: unknown }).cloudRelayUrl;
  if (typeof raw === "string" && raw.length > 0) return raw;
  if (raw === null) return null;
  return undefined;
}

export function deriveCloudflareUrl(caps: unknown): string | null | undefined {
  const raw = (caps as { cloudflareUrl?: unknown }).cloudflareUrl;
  if (typeof raw === "string" && raw.length > 0) return raw;
  if (raw === null) return null;
  return undefined;
}

/**
 * Undefined keeps prior; a known state sets it. Any other value is not a
 * reading and is ignored rather than mapped to "local".
 */
export function deriveWfbFailoverState(
  caps: unknown,
): WfbFailoverState | undefined {
  const raw = (caps as { wfbFailoverState?: unknown }).wfbFailoverState;
  if (raw === "local" || raw === "cloud_relay" || raw === "failed") return raw;
  return undefined;
}

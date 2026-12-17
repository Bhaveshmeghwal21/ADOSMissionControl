/**
 * Parameter metadata provider — firmware-dispatched, local-first.
 *
 * `loadParamMetadata` returns a usable metadata Map for ANY firmware, keyed on
 * the full FirmwareType (never collapsed to an ArduPilot vehicle): the bundled
 * metadata (instant, offline), with the FC-served live overlay merged over it
 * for a live PX4 connection (exact to the connected vehicle, re-fetched
 * best-effort, never cached). Never throws.
 *
 * @module protocol/param-metadata/index
 * @license GPL-3.0-only
 */

import type { DroneProtocol } from "../types/protocol";
import type { FirmwareType } from "../types";
import type { VehicleClass } from "../types/enums";
import type { ArduPilotVehicle, ParamMetadata } from "./types";
import { loadBundled } from "./bundled";
import { mergeMetaMaps } from "./merge";
import { fetchPx4LiveParamMetadata } from "./px4-live-overlay";

export type {
  ParamMetadata,
  ParamValueType,
  ArduPilotVehicle,
  SerializedMeta,
  ParamSnapshot,
  ParamSnapshotProvenance,
} from "./types";

// ── Query ─────────────────────────────────────────────────────

export interface ParamMetadataQuery {
  /** The real dispatch key. */
  firmwareType: FirmwareType;
  vehicleClass?: VehicleClass | null;
  /** Live connection — enables the best-effort FC-served exact overlay. */
  protocol?: DroneProtocol | null;
}

// ── Vehicle mapping (retained for back-compat) ────────────────

export function firmwareTypeToVehicle(ft: FirmwareType): ArduPilotVehicle | null {
  switch (ft) {
    case "ardupilot-copter": return "ArduCopter";
    case "ardupilot-plane":  return "ArduPlane";
    case "ardupilot-rover":  return "Rover";
    case "ardupilot-sub":    return "ArduSub";
    default: return null;
  }
}

// ── Cache ─────────────────────────────────────────────────────

/** Bundled metadata, keyed by firmwareType. */
const memoryCache = new Map<FirmwareType, Map<string, ParamMetadata>>();

async function loadCoreParamMetadata(
  q: ParamMetadataQuery,
): Promise<Map<string, ParamMetadata>> {
  const mem = memoryCache.get(q.firmwareType);
  if (mem) return mem;
  const base = await loadBundled(q.firmwareType);
  memoryCache.set(q.firmwareType, base);
  return base;
}

// ── Public API ────────────────────────────────────────────────

/**
 * Load parameter metadata for a vehicle. Always resolves to a usable Map
 * (bundled floor at minimum). Never throws.
 *
 * When `q.protocol` is a live PX4 connection, the FC-served live overlay
 * (COMPONENT_METADATA -> general metadata -> parameter metadata, see
 * `px4-live-overlay.ts`) is layered on top as the highest-precedence tier.
 * That fetch is deliberately NOT cached: it is exact to the connected vehicle
 * instance (a custom board or firmware fork), so it is re-fetched
 * (best-effort) on every call.
 */
export async function loadParamMetadata(
  q: ParamMetadataQuery,
): Promise<Map<string, ParamMetadata>> {
  const core = await loadCoreParamMetadata(q);
  if (!q.protocol || q.firmwareType !== "px4") return core;
  const live = await fetchPx4LiveParamMetadata(q.protocol);
  return live.size > 0 ? mergeMetaMaps(core, live) : core;
}

/** Drop the cached metadata for a firmware and load it again. */
export async function refreshParamMetadata(
  q: ParamMetadataQuery,
): Promise<Map<string, ParamMetadata>> {
  memoryCache.delete(q.firmwareType);
  return loadParamMetadata(q);
}

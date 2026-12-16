/**
 * @module hardware/radio/status-radio
 * @description Picks the radio block for the node a panel is rendering
 * from the per-node fleet status rows, so the live link card can render
 * either from the direct LAN poll or from the node's status row.
 * @license GPL-3.0-only
 */

import type { RadioState } from "@/lib/api/ground-station/types";
import { LAN_SNAPSHOT_STALE_MS } from "@/stores/ground-station/link-store";

/**
 * How old a status row may be and still count as a reading. A node that went
 * offline leaves its last row in place; without this the Radio tab renders an
 * hour-old SNR, MCS and acquire state as current.
 */
export const STATUS_ROW_MAX_AGE_MS = 15_000;

export interface StatusRadioRow {
  status?: {
    radio?: RadioState;
    deviceId?: string;
    mdnsHost?: string;
    name?: string;
    updatedAt?: number;
  } | null;
  drone?: {
    deviceId?: string;
    name?: string;
    mdnsHost?: string;
  };
}

export interface PickedStatusRadio {
  radio: RadioState | null;
  hostname: string | null;
  /** Epoch ms the row was last written, or null when it carries no stamp. */
  updatedAt: number | null;
}

/**
 * Pick the radio block belonging to the node whose panel is rendering,
 * keyed by that node's deviceId. Selecting "the freshest row carrying any
 * radio block" would render one node's radio on another node's panel — a
 * status surface reporting a different node's link (no fabricated reading). When the
 * deviceId is unknown, or no matching row carries a radio block, this
 * returns nulls so the panel falls back to its own direct-poll data rather
 * than borrowing a peer's snapshot.
 */
export function pickRadioFromStatus(
  rows: unknown,
  deviceId: string | null,
): PickedStatusRadio {
  const none: PickedStatusRadio = { radio: null, hostname: null, updatedAt: null };
  if (!deviceId || !Array.isArray(rows) || rows.length === 0) return none;
  for (const row of rows as StatusRadioRow[]) {
    const rowDeviceId = row.drone?.deviceId ?? row.status?.deviceId;
    if (rowDeviceId !== deviceId) continue;
    const radio = row.status?.radio;
    if (!radio) continue;
    return {
      radio,
      hostname:
        row.drone?.mdnsHost ?? row.drone?.name ?? row.drone?.deviceId ?? null,
      updatedAt:
        typeof row.status?.updatedAt === "number" ? row.status.updatedAt : null,
    };
  }
  return none;
}

export interface RadioSourceInput {
  /** Stamp on the picked status row, null when it carries none. */
  statusUpdatedAt: number | null;
  /** When the LAN poll last landed a status snapshot, null when never. */
  lanFetchedAt: number | null;
  now: number;
}

export interface RadioSource {
  /** The status row is young enough to be a reading at all. */
  statusFresh: boolean;
  /** The LAN snapshot is young enough to be a reading at all. */
  lanFresh: boolean;
  /**
   * The status row proves, by its own timestamp, that it is newer than the LAN
   * snapshot. Only then may it override a value the LAN poll also carries.
   */
  statusWinsShared: boolean;
}

/**
 * Which source may speak for a reading both the LAN poll and the status row
 * carry (RSSI, bitrate, channel, FEC).
 *
 * The panel used to prefer the status row unconditionally and with no staleness
 * check at all, so an hour-old heartbeat beat a 2 Hz LAN poll from the agent
 * sitting on the same network. Local-first is the rule: the status row wins a
 * shared reading only when it carries a timestamp newer than the LAN snapshot,
 * and a row with no timestamp never wins. Status-only readings (SNR, MCS,
 * adapter health, acquire state) still come from the row, but only while
 * `statusFresh` — a stale row is not a reading.
 */
export function resolveRadioSource(input: RadioSourceInput): RadioSource {
  const { statusUpdatedAt, lanFetchedAt, now } = input;
  const statusFresh =
    statusUpdatedAt !== null && now - statusUpdatedAt <= STATUS_ROW_MAX_AGE_MS;
  const lanFresh =
    lanFetchedAt !== null && now - lanFetchedAt <= LAN_SNAPSHOT_STALE_MS;
  return {
    statusFresh,
    lanFresh,
    statusWinsShared:
      statusFresh &&
      (!lanFresh || (lanFetchedAt !== null && statusUpdatedAt! > lanFetchedAt)),
  };
}

/**
 * Pick the freshest fleet node that is RECEIVING a peer's downlink — it reports
 * a valid WFB decode rate. This is the calibration measurement source: the
 * receiver's decode-side stats are what a transmit-side sweep is scored
 * against. Returns nulls when no node in the fleet reports decode stats.
 */
export function pickReceiverFromStatus(rows: unknown): PickedStatusRadio {
  const none: PickedStatusRadio = { radio: null, hostname: null, updatedAt: null };
  if (!Array.isArray(rows) || rows.length === 0) return none;
  let bestRadio: RadioState | null = null;
  let bestHost: string | null = null;
  let bestUpdatedAt = -Infinity;
  for (const row of rows as StatusRadioRow[]) {
    const radio = row.status?.radio;
    if (!radio || radio.validRxPacketsPerS == null) continue;
    const updatedAt = typeof row.status?.updatedAt === "number" ? row.status.updatedAt : 0;
    if (updatedAt > bestUpdatedAt) {
      bestUpdatedAt = updatedAt;
      bestRadio = radio;
      bestHost = row.drone?.mdnsHost ?? row.drone?.name ?? row.drone?.deviceId ?? null;
    }
  }
  if (bestRadio === null) return none;
  return {
    radio: bestRadio,
    hostname: bestHost,
    updatedAt: bestUpdatedAt > 0 ? bestUpdatedAt : null,
  };
}

"use client";

/**
 * @module use-telemetry-latest
 * @description The selected drone's telemetry, read from the store's shown
 * record (`useTelemetryStore` points its top-level rings at
 * `byDrone.get(selectedDroneId)` on every selection change). These hooks and
 * `useThrottledTelemetryVersion` are the only places outside `src/stores` that
 * read the store's `_version`; ESLint enforces it.
 * @license GPL-3.0-only
 */

import {
  useTelemetryStore,
  ringsByChannel,
  type TelemetryChannel,
  type TelemetrySampleOf,
} from "@/stores/telemetry-store";
import { useClockStore } from "@/stores/clock-store";
import { useClockTick } from "@/lib/agent/freshness";
import { isFresh, type Timestamped } from "@/lib/telemetry/freshness";
import type { RingBuffer } from "@/lib/ring-buffer";

/** Channels whose samples carry a `timestamp`. */
type TimestampedChannel = {
  [K in TelemetryChannel]: TelemetrySampleOf<K> extends Timestamped ? K : never;
}[TelemetryChannel];

/**
 * Returns the latest value from the selected drone's ring for `field`.
 *
 * The selector calls `.latest()` inside Zustand's subscription, so the caller
 * re-renders when that sample changes, not on every telemetry push.
 *
 * @example
 *   const position = useTelemetryLatest("position");
 *   // position: PositionData | undefined
 */
export function useTelemetryLatest<K extends TelemetryChannel>(
  field: K,
): TelemetrySampleOf<K> | undefined {
  return useTelemetryStore((s) => ringsByChannel(s)[field].latest());
}

/**
 * A value that changes only when the selected drone's `field` ring gains a
 * sample (or the selection moves). Charts and panels that read a ring in place
 * key their memos on it, so a sample on one channel re-renders that surface
 * alone instead of every surface on every telemetry push.
 */
export function useRingStamp(field: TimestampedChannel): string {
  return useTelemetryStore((s) => {
    const ring: RingBuffer<Timestamped> = ringsByChannel(s)[field];
    return `${s.shownDroneId}:${ring.length}:${ring.latest()?.timestamp ?? 0}`;
  });
}

/**
 * The store's version: advances once per frame while the selected drone
 * records anything, and on every selection change. For surfaces that read
 * many rings at once (a debug table, replay readouts).
 */
export function useTelemetryVersion(): number {
  return useTelemetryStore((s) => s._version);
}

/**
 * The latest sample of a channel, or `undefined` once it is older than the
 * telemetry freshness threshold.
 *
 * Subscribes to the channel's own latest sample, so a push on another channel
 * does not re-render the caller; the shared 1 Hz clock re-evaluates freshness
 * so a channel that goes silent still drops to `undefined`.
 */
export function useFreshTelemetry<K extends TimestampedChannel>(
  field: K,
): TelemetrySampleOf<K> | undefined {
  const latest = useTelemetryLatest(field);
  useClockTick();
  const now = useClockStore((s) => s.now);
  if (latest === undefined) return undefined;
  return isFresh((latest as Timestamped).timestamp, now) ? latest : undefined;
}

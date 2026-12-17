"use client";

/**
 * @module use-nav-feed
 * @description Read hooks over the navigation feed (`nav-stream-store`). Each
 * hook returns the payload with its receive time; callers apply the HUD
 * staleness rules.
 *
 * @license GPL-3.0-only
 */

import type { FollowState, MapStatus, NavState } from "@/lib/hud/nav-types";
import { useNavStreamStore, type DroneNavFeed, type Stamped } from "@/stores/nav-stream-store";

export const FOLLOW_ME_PLUGIN_ID = "com.altnautica.follow-me";
/** Navigation publishes the pose, scan, map status and `plugin.navigation.state`. */
export const NAVIGATION_PLUGIN_ID = "com.altnautica.navigation";

/** The drone's LAN nav feed (pose, scan, trail, occupancy, events). */
export function useNavFeed(droneId: string | null | undefined): DroneNavFeed | undefined {
  return useNavStreamStore((s) => (droneId ? s.byDrone[droneId] : undefined));
}

/** Latest `follow.state` from the nav stream. */
export function useFollowStateEntry(droneId: string | null | undefined): Stamped<FollowState> | null {
  return useNavStreamStore((s) => (droneId ? s.byDrone[droneId]?.follow : undefined)) ?? null;
}

/** Latest Navigation `plugin.navigation.state`. */
export function useNavStateEntry(droneId: string | null | undefined): Stamped<NavState> | null {
  return useNavStreamStore((s) => (droneId ? s.byDrone[droneId]?.nav : undefined)) ?? null;
}

/** Latest Navigation map status. */
export function useMapStatusEntry(droneId: string | null | undefined): Stamped<MapStatus> | null {
  return useNavStreamStore((s) => (droneId ? s.byDrone[droneId]?.map : undefined)) ?? null;
}

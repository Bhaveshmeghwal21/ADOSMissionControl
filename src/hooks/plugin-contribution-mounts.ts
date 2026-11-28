/**
 * @module plugin-contribution-mounts
 * @description Slot matching for plugin contributions, and the demo's
 * in-memory inline mounts. Used by {@link usePluginContributions}.
 * @license GPL-3.0-only
 */

import type { PluginSlotContribution } from "@/components/plugins/PluginHostProvider";
import {
  PLUGIN_SLOTS,
  slotOffersOnProfile,
  type GcsContributeRow,
  type PluginSlotName,
  type PairedNodeProfile,
} from "@/lib/plugins/types";
import type { DemoModules } from "@/lib/demo/load";

/** The demo modules the inline mounts read, once loaded. */
export interface DemoInlineSources {
  followMe: DemoModules["followMe"];
  extensionPages: DemoModules["extensionPages"];
}

/** A renderable contribution carrying the slot it mounts into. */
export type SlottedContribution = PluginSlotContribution & { slot: PluginSlotName };

export const EMPTY_CONTRIBUTIONS: ReadonlyArray<SlottedContribution> = Object.freeze([]);

const KNOWN_SLOTS = new Set<string>(PLUGIN_SLOTS);
function isKnownSlot(slot: string): slot is PluginSlotName {
  return KNOWN_SLOTS.has(slot);
}

/** Whether a manifest entry mounts in `slot` (any slot when unset) on a node of
 * `nodeProfile`: a known slot, with a per-node page slot profile-narrowed to
 * the node, matching the header/body filter so an off-profile page never
 * mounts. */
export function entryMounts(
  entry: GcsContributeRow,
  slot: PluginSlotName | undefined,
  nodeProfile: PairedNodeProfile | undefined,
): entry is GcsContributeRow & { slot: PluginSlotName } {
  return (
    (!slot || entry.slot === slot) &&
    isKnownSlot(entry.slot) &&
    slotOffersOnProfile(entry.slot, entry.profile, nodeProfile)
  );
}

/** The demo's inline mounts on a node: the Follow-Me tab body on the demo
 * drones running it, and the Capture, Reconstruct and Navigation stand-ins for
 * every page their manifests declare on the node's profile (a top-level surface only on a
 * node whose profile is known). In-memory modules handed straight to the host
 * (no trust gate, no agent). */
export function demoInlineContributions(
  sources: DemoInlineSources,
  deviceId: string | null,
  slot: PluginSlotName | undefined,
  nodeProfile: PairedNodeProfile | undefined,
): ReadonlyArray<SlottedContribution> {
  if (deviceId === null) return EMPTY_CONTRIBUTIONS;
  const out: SlottedContribution[] = [];
  const tab = sources.followMe.getDemoFollowMeContribution(deviceId);
  if (tab && entryMounts(tab.entry, slot, nodeProfile)) out.push(tab.contribution);
  for (const page of sources.extensionPages.DEMO_EXTENSION_PAGE_CONTRIBUTIONS) {
    if (page.entry.slot === "node.surface" && nodeProfile === undefined) continue;
    if (entryMounts(page.entry, slot, nodeProfile)) out.push(page.contribution);
  }
  return out;
}

"use client";

/**
 * @module AgentBridges
 * @description Route-agnostic mount for the agent-state bridges. These all
 * render null and key off the global connection and local-node stores, so
 * they keep the per-device fleet status and the selected drone's feeds live
 * on every route, not just the Command page. Mounted once in CommandShell so a
 * drone selected on the Dashboard shows live companion-computer data in place.
 *
 * AgentMavlinkBridge is mounted separately in CommandShell (it owns the FC
 * link and must persist across selection changes).
 * @license GPL-3.0-only
 */

import { useSettingsStore } from "@/stores/settings-store";
import { useFleetNodes } from "@/hooks/use-fleet-nodes";
import { isDemoMode } from "@/lib/utils";
import { CommandFleetLocalBridge } from "./CommandFleetLocalBridge";
import { VisionDetectionsBridge } from "./VisionDetectionsBridge";
import { NavStreamBridge } from "./NavStreamBridge";
import { PilotStreamBridge } from "./PilotStreamBridge";

export function AgentBridges() {
  const demoMode = useSettingsStore((s) => s.demoMode);
  const fleetNodes = useFleetNodes();

  // In demo the mock engine seeds the fleet + agent stores directly; the real
  // LAN bridges would only fail to reach a node and spam retries.
  if (demoMode || isDemoMode()) return null;

  return (
    <>
      <CommandFleetLocalBridge enabled={fleetNodes.length > 0} />
      {/* Opens the selected drone's detection WS local-first (host+key from
          local-nodes-store), so bounding boxes flow on any tab. */}
      <VisionDetectionsBridge />
      {/* The selected drone's follow / nav / pose / scan / map feed. */}
      <NavStreamBridge />
      <PilotStreamBridge />
    </>
  );
}

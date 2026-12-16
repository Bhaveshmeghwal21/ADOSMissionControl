"use client";

/**
 * @module AgentConnectPanel
 * @description The ADOS Drone Agent pairing body, without modal chrome, so it
 * can be embedded as the "Companion Computer" column of the unified Connect
 * dialog AND reused inside the standalone PairingDialog. Hosts the Add-a-node
 * form (probe + claim) and the install strip.
 * @license GPL-3.0-only
 */

import { AddNodeForm } from "./disconnected/AddNodeForm";
import { InstallAgentStrip } from "./disconnected/InstallAgentStrip";

export interface AgentConnectPanelProps {
  /** Forwarded once a node is paired; apiKey is already persisted in
   *  local-nodes-store. */
  onPaired?: (deviceId: string, apiKey: string, url: string) => void;
  /** Close the host surface (modal) after a successful pair. */
  onClose: () => void;
}

export function AgentConnectPanel({ onPaired, onClose }: AgentConnectPanelProps) {
  return (
    <div className="space-y-5">
      <AddNodeForm
        onPaired={(deviceId) => {
          // apiKey is already persisted in the local-nodes-store by
          // ProbeResultCard; forward for caller-side selection, then close
          // the host surface.
          onPaired?.(deviceId, "", "");
          onClose();
        }}
      />
      <InstallAgentStrip />
    </div>
  );
}

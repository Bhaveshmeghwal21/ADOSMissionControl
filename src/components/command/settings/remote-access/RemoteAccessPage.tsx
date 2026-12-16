"use client";

/**
 * @module command/settings/remote-access/RemoteAccessPage
 * @description The node's Remote access page: Tailscale first (install, put
 * the node on the operator's tailnet, publish it over HTTPS), then the
 * Cloudflare tunnel as the alternative.
 * @license GPL-3.0-only
 */

import { TailscaleCard } from "./TailscaleCard";
import { CloudflareTunnelSection } from "./CloudflareTunnelSection";

export function RemoteAccessPage({
  nodeDeviceId,
  config,
  readOnly,
  setValue,
}: {
  nodeDeviceId: string | null;
  config: Record<string, unknown> | null;
  readOnly: boolean;
  setValue: (key: string, value: string) => Promise<void>;
}) {
  return (
    <div className="space-y-4">
      <TailscaleCard nodeDeviceId={nodeDeviceId} />
      <CloudflareTunnelSection
        nodeDeviceId={nodeDeviceId}
        config={config}
        readOnly={readOnly}
        setValue={setValue}
      />
    </div>
  );
}

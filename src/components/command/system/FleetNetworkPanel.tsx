"use client";

/**
 * @module FleetNetworkPanel
 * @description The ADOS peer roster the agent reports. An empty roster is
 * not evidence that no peer exists, so it says only that none was reported.
 * @license GPL-3.0-only
 */

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { Network } from "lucide-react";
import { cn } from "@/lib/utils";
import { NO_DATA_GLYPH } from "@/lib/hud-draw";
import { useAgentConnectionStore } from "@/stores/agent-connection";
import { useFleetNetworkStore } from "@/stores/fleet-network-store";
import { CollapsibleSection } from "./shared";

export function FleetNetworkPanel() {
  const tq = useTranslations("command.fleetNetworkPanel");
  const t = useTranslations("fleetNetwork");
  const connected = useAgentConnectionStore((s) => s.connected);
  const peers = useFleetNetworkStore((s) => s.peers);
  const fetchPeers = useFleetNetworkStore((s) => s.fetchPeers);

  useEffect(() => {
    if (connected) fetchPeers();
  }, [connected, fetchPeers]);

  return (
    <CollapsibleSection
      title={tq("fleetNetwork")}
      icon={Network}
      defaultOpen={false}
      badge={peers.length > 0 ? peers.length : undefined}
    >
      {peers.length === 0 ? (
        <p className="text-xs text-text-tertiary">{t("noPeers")}</p>
      ) : (
        <div className="border border-border-default rounded-lg p-4 bg-bg-secondary">
          <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-text-secondary">
            {t("adosPeers")}
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-border-default text-text-tertiary">
                  <th className="text-left py-1.5 pr-3 font-medium">{t("peerName")}</th>
                  <th className="text-right py-1.5 pr-3 font-medium">{t("signal")}</th>
                  <th className="text-right py-1.5 pr-3 font-medium">{t("distance")}</th>
                  <th className="text-right py-1.5 pr-3 font-medium">{t("battery")}</th>
                  <th className="text-center py-1.5 pr-3 font-medium">{t("tier")}</th>
                  <th className="text-right py-1.5 font-medium">{t("link")}</th>
                </tr>
              </thead>
              <tbody>
                {peers.map((peer) => (
                  <tr
                    key={peer.id}
                    className="border-b border-border-default last:border-b-0"
                  >
                    <td className="py-1.5 pr-3">
                      <div className="flex items-center gap-2">
                        <span className="text-text-primary font-medium">
                          {peer.name}
                        </span>
                        <span className="text-[10px] text-text-tertiary font-mono">
                          {peer.id}
                        </span>
                      </div>
                    </td>
                    <td className="py-1.5 pr-3 text-right font-mono text-text-secondary">
                      {peer.signal_dbm === undefined ? NO_DATA_GLYPH : `${peer.signal_dbm} dBm`}
                    </td>
                    <td className="py-1.5 pr-3 text-right font-mono text-text-secondary">
                      {peer.distance_m === undefined ? NO_DATA_GLYPH : `${peer.distance_m} m`}
                    </td>
                    <td className="py-1.5 pr-3 text-right">
                      {/* An unreported battery is NOT 0%: rendering it as one
                          painted every peer that omits the field red-critical. */}
                      <span
                        className={cn(
                          "font-mono",
                          peer.battery_percent === undefined
                            ? "text-text-tertiary"
                            : peer.battery_percent < 30
                              ? "text-status-error"
                              : peer.battery_percent < 50
                                ? "text-status-warning"
                                : "text-text-secondary"
                        )}
                      >
                        {peer.battery_percent === undefined ? NO_DATA_GLYPH : `${peer.battery_percent}%`}
                      </span>
                    </td>
                    <td className="py-1.5 pr-3 text-center">
                      <span className="px-1.5 py-0.5 text-[10px] rounded bg-bg-tertiary text-text-tertiary">
                        {peer.tier === undefined ? NO_DATA_GLYPH : `T${peer.tier}`}
                      </span>
                    </td>
                    <td className="py-1.5 text-right text-text-tertiary">
                      {peer.link_type}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </CollapsibleSection>
  );
}

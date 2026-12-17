"use client";

/**
 * @module command/settings/remote-access/CloudflareTunnelSection
 * @description The Cloudflare tunnel alternative to Tailscale: provider and
 * on/off are config writes (the node starts and enables its tunnel service
 * when the provider is Cloudflare and the tunnel is on, and stops it
 * otherwise), and the status row is the node's own report of that service, so
 * a start or stop that did not land reads as such.
 * @license GPL-3.0-only
 */

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Cloud } from "lucide-react";
import type { SetupStatus } from "@/lib/agent/agent-api.generated";
import {
  ConfigReadonlyRow,
  ConfigSelectField,
  ConfigToggleField,
  type ToggleConfirm,
} from "../ConfigFields";
import { readConfigPath } from "../use-node-config";
import { useNodeDirectAgent } from "../use-node-direct-agent";
import { Section } from "../Section";

type TunnelStatus = SetupStatus["remote_access"]["status"];

/** How often the tunnel report is re-read. The node starts or stops the
 * tunnel service after a config write without waiting on it, so the report
 * catches up on the next read. */
const TUNNEL_POLL_MS = 5000;

/** The Cloudflare tunnel publishes these reach endpoints once provisioned. */
const TUNNEL_URL_KEYS = [
  ["remote_access.cloudflare.setup_url", "setupUrlLabel"],
  ["remote_access.cloudflare.api_url", "apiUrlLabel"],
  ["remote_access.cloudflare.video_whep_url", "videoUrlLabel"],
  ["remote_access.cloudflare.mavlink_ws_url", "mavlinkUrlLabel"],
] as const;

/** The node's own report of its tunnel service, read from its setup status
 * over a connection attached to this node. Null while unread or when there
 * is no direct connection. */
function useTunnelStatus(nodeDeviceId: string | null): {
  status: TunnelStatus | null;
  error: string | null;
  reachable: boolean;
} {
  const client = useNodeDirectAgent(nodeDeviceId)?.client ?? null;
  const [read, setRead] = useState<{
    client: unknown;
    status: TunnelStatus;
    error: string;
  } | null>(null);
  useEffect(() => {
    if (!client) return;
    let current = true;
    const load = () => {
      client
        .getSetupStatus()
        .then((s) => {
          if (current) {
            setRead({
              client,
              status: s.remote_access.status,
              error: s.remote_access.error,
            });
          }
        })
        .catch(() => {});
    };
    load();
    const timer = setInterval(load, TUNNEL_POLL_MS);
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, [client]);
  // A report read from a previously attached node never renders here.
  const mine = read !== null && read.client === client ? read : null;
  return {
    status: mine?.status ?? null,
    error: mine?.error ? mine.error : null,
    reachable: client !== null,
  };
}

export function CloudflareTunnelSection({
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
  const tunnel = useTunnelStatus(nodeDeviceId);
  const t = useTranslations("remoteAccess.cloudflare");
  const providerOptions = [
    { value: "none", label: t("optionNone") },
    { value: "cloudflare", label: t("optionCloudflare") },
  ];
  // Turning the tunnel off takes the node off the internet, which also cuts
  // an operator who is reaching it through that tunnel.
  const tunnelOffConfirm = useMemo<ToggleConfirm>(
    () => ({
      when: (next) => !next,
      title: t("offConfirmTitle"),
      message: t("offConfirmMessage"),
      confirmLabel: t("offConfirmAction"),
    }),
    [t],
  );

  return (
    <Section title={t("title")} icon={Cloud} blurb={t("blurb")}>
      <ConfigSelectField
        configKey="remote_access.provider"
        label={t("providerLabel")}
        hint={t("providerHint")}
        options={providerOptions}
        config={config}
        readOnly={readOnly}
        setValue={setValue}
      />
      <ConfigToggleField
        configKey="remote_access.cloudflare.enabled"
        label={t("enabledLabel")}
        hint={t("activeHint")}
        config={config}
        readOnly={readOnly}
        setValue={setValue}
        confirm={tunnelOffConfirm}
      />
      <div className="flex flex-col gap-1">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-xs text-text-secondary">{t("statusLabel")}</span>
          <span className="font-mono text-xs text-text-primary">
            {!tunnel.reachable
              ? t("statusNotMeasured")
              : tunnel.status === null
                ? t("statusUnknown")
                : t(`status_${tunnel.status}`)}
          </span>
        </div>
        {tunnel.error ? (
          <p className="text-[11px] text-status-error">{tunnel.error}</p>
        ) : null}
        <p className="text-[11px] text-text-tertiary">{t("statusHint")}</p>
      </div>
      {TUNNEL_URL_KEYS.map(([key, labelKey]) => {
        const v = readConfigPath(config, key);
        return typeof v === "string" && v.length > 0 ? (
          <ConfigReadonlyRow key={key} configKey={key} label={t(labelKey)} config={config} />
        ) : null;
      })}
    </Section>
  );
}

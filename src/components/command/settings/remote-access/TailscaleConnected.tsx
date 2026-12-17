"use client";

/**
 * @module command/settings/remote-access/TailscaleConnected
 * @description The Tailscale card once the node is on a tailnet: its tailnet
 * name and address, the HTTPS publish (or why it cannot publish yet), saving
 * the published address on this node's record, and Stop publishing /
 * Disconnect behind a confirmation that warns when the operator would cut
 * their own connection.
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import type { TailscaleStatus } from "@/lib/agent/agent-api.generated";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { LinkPanel } from "@/components/ui/link-panel";
import { useLocalNodesStore } from "@/stores/local-nodes-store";
import { ReadRow } from "../Section";
import type { TailscaleController } from "./use-tailscale";

const DNS_ADMIN_URL = "https://login.tailscale.com/admin/dns";

type Pending = "stop" | "logout" | null;

export function TailscaleConnected({
  ts,
  status,
  nodeDeviceId,
}: {
  ts: TailscaleController;
  status: TailscaleStatus;
  nodeDeviceId: string | null;
}) {
  const t = useTranslations("remoteAccess.tailscale");
  const [pending, setPending] = useState<Pending>(null);
  const localNode = useLocalNodesStore((s) =>
    nodeDeviceId ? s.nodes.find((n) => n.deviceId === nodeDeviceId) : undefined,
  );
  const setNodeTailnetUrl = useLocalNodesStore((s) => s.setNodeTailnetUrl);
  const url = status.serve.enabled ? status.serve.url : null;
  const ipv4 = status.ips.find((ip) => !ip.includes(":")) ?? status.ips[0] ?? null;
  const tailnetWarning = ts.viaTailnet ? ` ${t("viaTailnetWarning")}` : "";

  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <ReadRow label={t("nodeName")} value={status.dns_name} />
        <ReadRow label={t("tailnet")} value={status.tailnet} />
        <ReadRow label={t("address")} value={ipv4} />
      </div>

      {!status.https_available ? (
        <div className="space-y-2">
          <p className="text-sm text-text-primary">{t("httpsOff")}</p>
          <div className="flex flex-wrap items-center gap-3">
            <a
              href={DNS_ADMIN_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs text-accent-primary underline"
            >
              {t("enableHttps")}
            </a>
            <Button variant="secondary" size="sm" onClick={ts.refresh}>
              {t("checkAgain")}
            </Button>
          </div>
        </div>
      ) : url ? (
        <div className="space-y-2">
          <p className="text-xs text-text-secondary">{t("publishedAt")}</p>
          <LinkPanel url={url} />
          {localNode ? (
            localNode.tailnetUrl === url.replace(/\/+$/, "") ? (
              <p className="text-xs text-status-success">{t("addressSaved")}</p>
            ) : (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setNodeTailnetUrl(localNode.deviceId, url)}
              >
                {t("useAddress")}
              </Button>
            )
          ) : null}
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-xs text-text-secondary">{t("publishHint")}</p>
          <Button
            onClick={() => void ts.run("https-on")}
            loading={ts.busy === "https-on"}
          >
            {t("publish")}
          </Button>
        </div>
      )}

      <div className="flex flex-wrap gap-2 border-t border-border-default pt-3">
        {url ? (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setPending("stop")}
            loading={ts.busy === "https-off"}
          >
            {t("stopPublishing")}
          </Button>
        ) : null}
        <Button
          variant="danger"
          size="sm"
          onClick={() => setPending("logout")}
          loading={ts.busy === "logout"}
        >
          {t("disconnect")}
        </Button>
      </div>

      <ConfirmDialog
        open={pending === "stop"}
        variant="danger"
        title={t("stopConfirmTitle")}
        message={`${t("stopConfirmMessage")}${tailnetWarning}`}
        confirmLabel={t("stopPublishing")}
        onCancel={() => setPending(null)}
        onConfirm={() => {
          setPending(null);
          void ts.run("https-off");
        }}
      />
      <ConfirmDialog
        open={pending === "logout"}
        variant="danger"
        title={t("disconnectConfirmTitle")}
        message={`${t("disconnectConfirmMessage")}${tailnetWarning}`}
        confirmLabel={t("disconnect")}
        onCancel={() => setPending(null)}
        onConfirm={() => {
          setPending(null);
          void ts.run("logout");
        }}
      />
    </div>
  );
}

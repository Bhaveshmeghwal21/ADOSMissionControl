"use client";

/**
 * @module command/settings/remote-access/TailscaleCard
 * @description The node's Tailscale card: install Tailscale, put the node on
 * the operator's tailnet, publish it over HTTPS, and take it off again. One
 * card per state the node reports; every action calls the node's own
 * remote-access routes over the connection attached to this node.
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Loader2, Network } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LinkPanel } from "@/components/ui/link-panel";
import { InfoNote, Section } from "../Section";
import { useTailscale, type TailscaleController } from "./use-tailscale";
import { TailscaleConnected } from "./TailscaleConnected";

const MANUAL_INSTALL_COMMAND = "curl -fsSL https://tailscale.com/install.sh | sh";
const MACHINES_ADMIN_URL = "https://login.tailscale.com/admin/machines";

export function TailscaleCard({ nodeDeviceId }: { nodeDeviceId: string | null }) {
  const t = useTranslations("remoteAccess.tailscale");
  const ts = useTailscale(nodeDeviceId);

  return (
    <Section title={t("title")} icon={Network} blurb={t("blurb")}>
      <TailscaleBody ts={ts} nodeDeviceId={nodeDeviceId} />
      {ts.error ? <ActionError code={ts.error.code} /> : null}
    </Section>
  );
}

function TailscaleBody({
  ts,
  nodeDeviceId,
}: {
  ts: TailscaleController;
  nodeDeviceId: string | null;
}) {
  const t = useTranslations("remoteAccess.tailscale");
  if (!ts.reachable) return <InfoNote>{t("needsDirect")}</InfoNote>;
  const status = ts.status;
  if (!status) {
    return (
      <p className="flex items-center gap-2 text-xs text-text-secondary">
        <Loader2 size={14} className="animate-spin" aria-hidden="true" />
        {t("loading")}
      </p>
    );
  }

  const job = status.install_job;
  if (job?.state === "running") {
    return (
      <div className="space-y-2">
        <p className="flex items-center gap-2 text-sm text-text-primary">
          <Loader2 size={14} className="animate-spin" aria-hidden="true" />
          {t("installing")}
        </p>
        <LogTail lines={job.log_tail} />
      </div>
    );
  }

  if (!status.installed) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-text-primary">{t("notInstalled")}</p>
        {job?.state === "failed" ? (
          <div className="space-y-2">
            <p className="text-xs text-status-error">{t("installFailed")}</p>
            <LogTail lines={job.log_tail} />
            <p className="text-xs text-text-secondary">{t("installManual")}</p>
            <code className="block select-all rounded bg-bg-tertiary px-2 py-1.5 font-mono text-xs">
              {MANUAL_INSTALL_COMMAND}
            </code>
          </div>
        ) : null}
        <Button
          onClick={() => void ts.run("install")}
          loading={ts.busy === "install"}
        >
          {t("install")}
        </Button>
      </div>
    );
  }

  if (status.backend_state === "NeedsMachineAuth") {
    return (
      <div className="space-y-2">
        <p className="text-sm text-text-primary">{t("waitingApproval")}</p>
        <a
          href={MACHINES_ADMIN_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="text-xs text-accent-primary underline"
        >
          {t("openMachines")}
        </a>
      </div>
    );
  }

  // Every state other than Running (NoState, NeedsLogin, Stopped, Starting)
  // means installed but not on a tailnet yet.
  if (status.backend_state !== "Running") return <ConnectStep ts={ts} />;

  return <TailscaleConnected ts={ts} status={status} nodeDeviceId={nodeDeviceId} />;
}

function ConnectStep({ ts }: { ts: TailscaleController }) {
  const t = useTranslations("remoteAccess.tailscale");
  const [showKey, setShowKey] = useState(false);
  const [authKey, setAuthKey] = useState("");

  return (
    <div className="space-y-3">
      <p className="text-sm text-text-primary">{t("notConnected")}</p>
      {ts.authUrl ? (
        <div className="space-y-2">
          <p className="text-xs text-text-secondary">{t("approveHint")}</p>
          <LinkPanel url={ts.authUrl} />
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          onClick={() => void ts.run("connect")}
          loading={ts.busy === "connect" && !showKey}
        >
          {ts.authUrl ? t("connectAgain") : t("connect")}
        </Button>
        <Button variant="ghost" size="sm" onClick={() => setShowKey((v) => !v)}>
          {t("useAuthKey")}
        </Button>
      </div>
      {showKey ? (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const key = authKey.trim();
            if (key) void ts.run("connect", key).then(() => setAuthKey(""));
          }}
        >
          <div className="min-w-60 flex-1">
            <Input
              type="password"
              autoComplete="off"
              label={t("authKeyLabel")}
              placeholder="tskey-auth-..."
              value={authKey}
              onChange={(e) => setAuthKey(e.target.value)}
            />
          </div>
          <Button
            type="submit"
            variant="secondary"
            disabled={!authKey.trim()}
            loading={ts.busy === "connect" && showKey}
          >
            {t("connectWithKey")}
          </Button>
        </form>
      ) : null}
    </div>
  );
}

function LogTail({ lines }: { lines: string[] }) {
  if (lines.length === 0) return null;
  return (
    <pre className="max-h-40 overflow-auto rounded bg-bg-tertiary p-2 font-mono text-[11px] text-text-secondary">
      {lines.join("\n")}
    </pre>
  );
}

function ActionError({ code }: { code: string | null }) {
  const t = useTranslations("remoteAccess.tailscale");
  const known =
    code === "https_not_enabled_in_tailnet" ||
    code === "not_installed" ||
    code === "already_installed";
  return (
    <p role="alert" className="text-xs text-status-error">
      {known ? t(`errors.${code}`) : t("errors.generic")}
    </p>
  );
}

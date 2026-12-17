"use client";

/**
 * @module PluginUpdateSettings
 * @description Per-plugin update settings drawer. Shown inside the
 * per-drone Plugins tab when the operator clicks an
 * `<UpdateAvailableBadge>` on a plugin card. Shows the running and the
 * newest available version, and turns the agent's registry auto-update for
 * the plugin on or off through the node's `POST /api/plugins/{id}/auto-update`.
 *
 * The node does not report its current auto-update switch in the plugin
 * list, so the setting reads as unknown until it is changed here.
 *
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { PluginAgentClient } from "@/lib/agent/plugin-client";
import { resolveLanAgent } from "@/lib/agent/resolve-agent";

interface PluginUpdateSettingsProps {
  /** Device id of the drone the plugin is installed on. */
  deviceId: string;
  /** Plugin identifier on the agent. */
  pluginId: string;
  /** Display name to render in the drawer title. */
  pluginName: string;
  /** Version currently running on the agent. */
  currentVersion: string;
  /** Newer version the agent found, if any. */
  latestVersion?: string;
  /** Closes the drawer. */
  onClose: () => void;
}

export function PluginUpdateSettings({
  deviceId,
  pluginId,
  pluginName,
  currentVersion,
  latestVersion,
  onClose,
}: PluginUpdateSettingsProps) {
  const t = useTranslations("pluginRegistry.autoUpdate.settings");
  const [autoUpdate, setAutoUpdate] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lan = resolveLanAgent(deviceId);

  const apply = async (enabled: boolean) => {
    if (!lan) return;
    setBusy(true);
    setError(null);
    try {
      const client = new PluginAgentClient(lan.agentUrl, lan.apiKey);
      setAutoUpdate(await client.setAutoUpdate(pluginId, enabled));
    } catch (err) {
      setError(t("setFailed", { error: err instanceof Error ? err.message : String(err) }));
    } finally {
      setBusy(false);
    }
  };

  const autoUpdateLabel =
    autoUpdate === null ? t("unknown") : autoUpdate ? t("on") : t("off");

  return (
    <div
      data-testid={`plugin-update-settings-${pluginId}`}
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-scrim/50 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-md border border-border-default bg-bg-secondary p-4 shadow-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="mb-3 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold text-text-primary">
              {t("title", { pluginName })}
            </h2>
            <code className="block truncate text-xs text-text-tertiary">
              {pluginId}
            </code>
          </div>
          <button
            type="button"
            aria-label={t("close")}
            onClick={onClose}
            className="text-text-tertiary hover:text-text-primary"
          >
            <X size={16} />
          </button>
        </header>

        <dl className="mb-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 text-xs">
          <dt className="text-text-tertiary">{t("currentVersion")}</dt>
          <dd className="text-text-primary">v{currentVersion}</dd>
          {latestVersion ? (
            <>
              <dt className="text-text-tertiary">{t("latestAvailable")}</dt>
              <dd className="text-status-warning">v{latestVersion}</dd>
            </>
          ) : null}
          <dt className="text-text-tertiary">{t("autoUpdateLabel")}</dt>
          <dd className="text-text-primary">{autoUpdateLabel}</dd>
        </dl>

        <p className="mb-3 text-[11px] text-text-tertiary">
          {lan ? t("autoUpdateHint") : t("needsDirectLink")}
        </p>
        {error ? <p className="mb-3 text-[11px] text-status-error">{error}</p> : null}

        <div className="flex justify-end gap-2">
          <Button
            variant="secondary"
            size="sm"
            disabled={!lan || busy || autoUpdate === true}
            onClick={() => void apply(true)}
          >
            {t("turnOn")}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={!lan || busy || autoUpdate === false}
            onClick={() => void apply(false)}
          >
            {t("turnOff")}
          </Button>
          <Button variant="secondary" size="sm" onClick={onClose}>
            {t("close")}
          </Button>
        </div>
      </div>
    </div>
  );
}

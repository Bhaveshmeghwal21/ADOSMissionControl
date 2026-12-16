"use client";

/**
 * @module DronePluginCard
 * @description Single plugin row inside the per-drone Plugins list.
 * Renders the plugin name + version + status pill, an Enable/Disable
 * toggle, a Configure link, and a three-dot overflow menu. Enable, Disable
 * and Uninstall go straight to the node; Disable and Uninstall ask first.
 *
 * @license GPL-3.0-only
 */
import Link from "next/link";
import {
  MoreHorizontal,
  Settings,
  Trash2,
  ShieldCheck,
  Power,
  RotateCw,
} from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DropdownMenu } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import type { PluginInstallSummary } from "@/lib/plugins/types";
import type {
  PluginModelStatusEntry,
  PluginServiceStatusEntry,
} from "@/lib/agent/plugin-client-types";

import {
  DronePluginStatusPill,
  type DronePluginStatusLabel,
} from "./DronePluginStatusPill";
import { pluginDetailHref, useDronePluginActions } from "./use-drone-plugin-actions";
import { UpdateAvailableBadge } from "./UpdateAvailableBadge";
import { PluginUpdateSettings } from "./PluginUpdateSettings";

export interface DronePluginCardData extends PluginInstallSummary {
  /** Stable row key (`lan:<pluginId>`, `agent:<pluginId>` or a demo id). */
  installId: string;
  /** Device id of the drone the plugin runs on. */
  deviceId: string;
  /** Newer registry version the node reported, absent when current. */
  updateAvailable?: string;
  /** Per-model delivery outcome reported by the agent's install list. */
  modelStatus?: PluginModelStatusEntry[];
  /** Per-service readiness reported by the agent's install list. */
  serviceStatus?: PluginServiceStatusEntry[];
  /** Why the node stopped or refused the plugin (the agent's
   * `failure_reason`), absent when it has not failed. */
  failureReason?: string;
}

/** Dot colour for a model-delivery state: green resolved, amber needs-model,
 *  red verify-failed (a fetched model whose digest did not match the pin). */
function modelDotClass(state: string): string {
  if (state === "resolved") return "bg-status-success";
  if (state === "verify_failed") return "bg-status-error";
  return "bg-status-warning";
}

interface DronePluginCardProps {
  install: DronePluginCardData;
  /** Optional class on the card root. */
  className?: string;
}

export function DronePluginCard({ install, className }: DronePluginCardProps) {
  const t = useTranslations("dronePlugins");
  const {
    confirmRemoveOpen,
    setConfirmRemoveOpen,
    confirmDisableOpen,
    setConfirmDisableOpen,
    updateSettingsOpen,
    setUpdateSettingsOpen,
    busy,
    armedNote,
    statusLabel,
    isEnabled,
    handleToggleEnable,
    handleConfirmDisable,
    handleOverflow,
    handleRemove,
  } = useDronePluginActions(install);
  // Known delivery states read as words; an unrecognised one says so.
  const modelStateWord = (state: string) =>
    state === "resolved" || state === "needs_model" || state === "verify_failed"
      ? t(`modelState.${state}`)
      : t("modelState.unknown");

  return (
    <div
      data-testid={`drone-plugin-card-${install.pluginId}`}
      className={cn(
        "flex flex-col gap-2 rounded-md border border-border-default bg-bg-secondary p-3",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="truncate text-sm font-medium text-text-primary">
              {install.name}
            </span>
            <span className="text-xs text-text-tertiary">
              v{install.version}
            </span>
          </div>
          <code className="block truncate text-xs text-text-tertiary">
            {install.pluginId}
          </code>
          {install.modelStatus && install.modelStatus.length > 0 ? (
            <div
              data-testid="plugin-model-status"
              className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1"
            >
              {install.modelStatus.map((m) => (
                <span
                  key={m.model_id}
                  className="inline-flex items-center gap-1 text-xs text-text-tertiary"
                  title={
                    m.reason
                      ? t("modelStateReason", { state: modelStateWord(m.state), reason: m.reason })
                      : modelStateWord(m.state)
                  }
                >
                  <span
                    className={cn(
                      "h-1.5 w-1.5 rounded-full",
                      modelDotClass(m.state),
                    )}
                    aria-hidden
                  />
                  <span className="truncate">{m.model_id}</span>
                </span>
              ))}
            </div>
          ) : null}
          {install.serviceStatus && install.serviceStatus.length > 0 ? (
            <div
              data-testid="plugin-service-status"
              className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1"
            >
              {install.serviceStatus.map((s) => (
                <span
                  key={s.name}
                  className="inline-flex items-center gap-1 text-xs text-text-tertiary"
                  title={
                    s.ready
                      ? t("serviceReady")
                      : s.reason
                        ? t("serviceNotReadyReason", { reason: s.reason })
                        : t("serviceNotReady")
                  }
                >
                  <span
                    className={cn(
                      "h-1.5 w-1.5 rounded-full",
                      s.ready ? "bg-status-success" : "bg-status-error",
                    )}
                    aria-hidden
                  />
                  <span className="truncate">{s.name}</span>
                </span>
              ))}
            </div>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <UpdateAvailableBadge
            pluginId={install.pluginId}
            currentVersion={install.version}
            latestVersion={install.updateAvailable}
            onClick={() => setUpdateSettingsOpen(true)}
          />
          <DronePluginStatusPill label={statusLabel} />
        </div>
      </div>

      <div className="flex items-center justify-end gap-2">
        <Button
          variant={isEnabled ? "secondary" : "primary"}
          size="sm"
          icon={
            busy ? (
              <RotateCw className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Power className="h-3.5 w-3.5" />
            )
          }
          disabled={busy}
          onClick={handleToggleEnable}
        >
          {isEnabled ? t("disable") : t("enable")}
        </Button>
        <Link href={pluginDetailHref(install)} passHref>
          <Button
            variant="ghost"
            size="sm"
            icon={<Settings className="h-3.5 w-3.5" />}
          >
            {t("configure")}
          </Button>
        </Link>
        <DropdownMenu
          align="right"
          trigger={
            <Button
              variant="ghost"
              size="sm"
              aria-label={t("moreActions")}
              title={t("moreActions")}
              icon={<MoreHorizontal className="h-3.5 w-3.5" />}
            />
          }
          items={[
            {
              id: "permissions",
              label: t("viewPermissions"),
              icon: <ShieldCheck className="h-3.5 w-3.5" />,
            },
            { id: "divider", label: "", divider: true },
            {
              id: "uninstall",
              label: t("uninstall"),
              icon: <Trash2 className="h-3.5 w-3.5" />,
              danger: true,
            },
          ]}
          onSelect={handleOverflow}
        />
      </div>

      <ConfirmDialog
        open={confirmRemoveOpen}
        onConfirm={handleRemove}
        onCancel={() => setConfirmRemoveOpen(false)}
        title={t("uninstallConfirmTitle")}
        message={t("uninstallConfirmMessage", { name: install.name })}
        confirmLabel={t("uninstall")}
        variant="danger"
      />

      <ConfirmDialog
        open={confirmDisableOpen}
        onConfirm={handleConfirmDisable}
        onCancel={() => setConfirmDisableOpen(false)}
        title={t("disableConfirmTitle", { name: install.name })}
        message={
          armedNote
            ? `${t("disableConfirmMessage")} ${t(armedNote === "armed" ? "disableArmedNote" : "disableArmedUnknownNote")}`
            : t("disableConfirmMessage")
        }
        confirmLabel={t("disable")}
        variant="danger"
      />

      {updateSettingsOpen ? (
        <PluginUpdateSettings
          deviceId={install.deviceId}
          pluginId={install.pluginId}
          pluginName={install.name}
          currentVersion={install.version}
          latestVersion={install.updateAvailable}
          onClose={() => setUpdateSettingsOpen(false)}
        />
      ) : null}
    </div>
  );
}

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import { useToast } from "@/components/ui/toast";
import { isDemoMode } from "@/lib/utils";
import { nodeIdForDevice } from "@/lib/agent/node-id";
import { PluginAgentClient } from "@/lib/agent/plugin-client";
import { resolveLanAgent } from "@/lib/agent/resolve-agent";
import { useNodeRegistryStore } from "@/stores/node-registry";
import type { DronePluginStatusLabel } from "./DronePluginStatusPill";
import type { DronePluginCardData } from "./DronePluginCard";

/** Detail page of one plugin on its node. */
export function pluginDetailHref(install: { pluginId: string; deviceId: string }): string {
  return `/config/plugins/${encodeURIComponent(install.pluginId)}?device=${encodeURIComponent(install.deviceId)}`;
}

type PluginActionKind = "enable" | "disable" | "uninstall";

/**
 * Enable/disable and remove state of one plugin row. Every call goes
 * straight to the node's plugin API and the HTTP answer is the outcome; a
 * node the GCS cannot reach directly says so.
 */
export function useDronePluginActions(install: DronePluginCardData) {
  const t = useTranslations("dronePlugins");
  const { toast } = useToast();
  const router = useRouter();
  // What the disable confirm says about the aircraft, from the node's own
  // registry arm state: a drone with no managed
  // connection, and an arm state not known to be disarmed may still be armed.
  const nodeArm = useNodeRegistryStore(
    (s) => s.getEntry(nodeIdForDevice(install.deviceId))?.fc.armState ?? "unknown",
  );
  const armedNote: "armed" | "unknown" | null =
    nodeArm === "armed" ? "armed" : nodeArm !== "disarmed" ? "unknown" : null;

  const [confirmRemoveOpen, setConfirmRemoveOpen] = useState(false);
  const [confirmDisableOpen, setConfirmDisableOpen] = useState(false);
  const [updateSettingsOpen, setUpdateSettingsOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const actionWord = useCallback(
    (kind: PluginActionKind) =>
      kind === "enable" ? t("enable") : kind === "disable" ? t("disable") : t("uninstall"),
    [t],
  );

  const toastFailure = useCallback(
    (kind: PluginActionKind, error: string) => {
      toast(t("actionFailed", { action: actionWord(kind), error }), "error");
    },
    [actionWord, t, toast],
  );

  // No trust badge post-install, deliberately: the node's install row
  // carries a declared `signer_id`, not a verification result. The archive's
  // signature is verified at install time and the install pop-up badges that
  // outcome; the card shows status only.

  const statusLabel: DronePluginStatusLabel =
    install.status === "running"
      ? "running"
      : install.status === "enabled"
        ? "enabled"
        : install.status === "crashed"
          ? // A plugin the node stopped carries the node's reason; that is a
            // refusal, not a crash.
            install.failureReason
            ? "stopped"
            : "crashed"
          : install.status === "disabled"
            ? "disabled"
            : "installed";

  const isEnabled =
    install.status === "running" || install.status === "enabled";

  // Run one lifecycle action straight on the node.
  const runAction = useCallback(
    async (kind: PluginActionKind) => {
      if (busy) return;
      const lan = resolveLanAgent(install.deviceId);
      if (!lan) {
        toastFailure(kind, t("nodeUnreachable", { name: install.name }));
        return;
      }
      setBusy(true);
      try {
        const client = new PluginAgentClient(lan.agentUrl, lan.apiKey);
        if (kind === "enable") await client.enable(install.pluginId);
        else if (kind === "disable") await client.disable(install.pluginId);
        else await client.remove(install.pluginId);
        toast(
          kind === "enable"
            ? t("enableConfirmed", { name: install.name })
            : kind === "disable"
              ? t("disableConfirmed", { name: install.name })
              : t("uninstallConfirmed", { name: install.name }),
          "success",
        );
      } catch (err) {
        toastFailure(kind, err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(false);
      }
    },
    [busy, install.deviceId, install.name, install.pluginId, t, toast, toastFailure],
  );

  const handleToggleEnable = useCallback(async () => {
    if (isDemoMode()) {
      toast(t("demoActionDisabled"), "info");
      return;
    }
    // Stopping an extension asks first, as Uninstall does.
    if (isEnabled) {
      setConfirmDisableOpen(true);
      return;
    }
    await runAction("enable");
  }, [isEnabled, runAction, t, toast]);

  const handleConfirmDisable = useCallback(async () => {
    setConfirmDisableOpen(false);
    if (isDemoMode()) {
      toast(t("demoActionDisabled"), "info");
      return;
    }
    await runAction("disable");
  }, [runAction, t, toast]);

  const handleOverflow = useCallback(
    async (id: string) => {
      if (id === "permissions") {
        router.push(`${pluginDetailHref(install)}&tab=permissions`);
        return;
      }
      if (id === "uninstall") {
        setConfirmRemoveOpen(true);
        return;
      }
    },
    [install, router],
  );

  const handleRemove = useCallback(async () => {
    setConfirmRemoveOpen(false);
    if (isDemoMode()) {
      toast(t("demoActionDisabled"), "info");
      return;
    }
    await runAction("uninstall");
  }, [runAction, t, toast]);

  return {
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
  };
}

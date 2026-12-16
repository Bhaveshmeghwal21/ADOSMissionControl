"use client";

/**
 * @module PairingDialog
 * @description Standalone modal wrapper around <AgentConnectPanel/>, used by
 * the `/pair` deep-link page. A link's host is handed to the Add-a-node field
 * once.
 * @license GPL-3.0-only
 */

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { Modal } from "@/components/ui/modal";
import { usePairDialogStore } from "@/stores/pair-dialog-store";
import { AgentConnectPanel } from "./AgentConnectPanel";

interface PairingDialogProps {
  open: boolean;
  onClose: () => void;
  onPaired?: (deviceId: string, apiKey: string, url: string) => void;
  /** Deep-link supplied host, pre-loaded into the Add-a-node field. */
  initialHost?: string;
}

export function PairingDialog({ open, onClose, onPaired, initialHost }: PairingDialogProps) {
  const t = useTranslations("command");
  useEffect(() => {
    if (open && initialHost) usePairDialogStore.setState({ prefillHost: initialHost });
  }, [open, initialHost]);
  if (!open) return null;
  return (
    <Modal open onClose={onClose} title={t("pairNewNodeTitle")} size="sm" className="max-h-[90vh] overflow-y-auto">
      <AgentConnectPanel onClose={onClose} onPaired={onPaired} />
    </Modal>
  );
}

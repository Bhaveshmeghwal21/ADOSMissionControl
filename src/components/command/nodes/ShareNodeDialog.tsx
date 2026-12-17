"use client";

/**
 * @module nodes/ShareNodeDialog
 * @description "Share node": a link (and QR code) that adds this node, with its
 * access key, to Mission Control on another device. The key rides in the URL
 * fragment, so it never reaches a server, but anyone holding the link can
 * control the node, and the dialog says so before showing it.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { AlertTriangle } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { LinkPanel } from "@/components/ui/link-panel";
import { useLocalNodesStore } from "@/stores/local-nodes-store";
import { buildShareLink } from "@/lib/nodes/share-link";

export function ShareNodeDialog({
  deviceId,
  onClose,
}: {
  deviceId: string;
  onClose: () => void;
}) {
  const t = useTranslations("shareNode");
  const node = useLocalNodesStore((s) => s.nodes.find((n) => n.deviceId === deviceId));
  if (!node) return null;
  const link = buildShareLink(window.location.origin, node);

  return (
    <Modal open onClose={onClose} title={t("title", { name: node.name })} size="sm">
      <div className="space-y-3">
        <div className="flex items-start gap-2 rounded border border-status-warning/30 bg-status-warning/10 p-3 text-xs text-text-secondary">
          <AlertTriangle size={14} className="mt-0.5 shrink-0 text-status-warning" aria-hidden="true" />
          <p>{t("warning")}</p>
        </div>
        <p className="text-xs text-text-secondary">{t("hint")}</p>
        <LinkPanel url={link} openable={false} />
      </div>
    </Modal>
  );
}

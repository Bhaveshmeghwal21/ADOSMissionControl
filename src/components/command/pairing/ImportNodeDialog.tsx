"use client";

/**
 * @module pairing/ImportNodeDialog
 * @description Adds a node from a "Share node" link. Probes the node with the
 * key the link carries (LAN or tailnet address, whichever this page can
 * reach), refuses a link whose address now answers as a different node, and
 * saves it to this browser's nodes. A node already saved here with a
 * different address or key is updated only after the operator confirms.
 * @license GPL-3.0-only
 */

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Loader2 } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { probeAgent } from "@/lib/agent/local-pair-client";
import type { ProbeResult } from "@/lib/agent/local-pair/types";
import { useLocalNodesStore, type LocalNode } from "@/stores/local-nodes-store";
import { nodeFromShare, shareTargets, type SharedNode } from "@/lib/nodes/share-link";

type ImportState =
  | { kind: "probing" }
  | { kind: "confirm"; node: LocalNode; existing: LocalNode }
  | { kind: "failed"; reason: "unreachable" | "otherNode" };

interface ImportNodeDialogProps {
  shared: SharedNode;
  onDone: (deviceId: string | null) => void;
}

async function probeShared(shared: SharedNode, signal: AbortSignal): Promise<ProbeResult | null> {
  for (const target of shareTargets(shared, window.location.protocol)) {
    try {
      return await probeAgent(target, signal, shared.apiKey);
    } catch (e) {
      if (signal.aborted) throw e;
    }
  }
  return null;
}

export function ImportNodeDialog({ shared, onDone }: ImportNodeDialogProps) {
  const t = useTranslations("shareNode.import");
  const [phase, setPhase] = useState<ImportState>({ kind: "probing" });

  useEffect(() => {
    const ctrl = new AbortController();
    probeShared(shared, ctrl.signal)
      .then((probe) => {
        if (ctrl.signal.aborted) return;
        if (!probe) return setPhase({ kind: "failed", reason: "unreachable" });
        if (probe.deviceId !== shared.deviceId) {
          return setPhase({ kind: "failed", reason: "otherNode" });
        }
        const node = nodeFromShare(shared, probe);
        const existing = useLocalNodesStore
          .getState()
          .nodes.find((n) => n.deviceId === node.deviceId);
        if (existing && (existing.hostname !== node.hostname || existing.apiKey !== node.apiKey)) {
          return setPhase({ kind: "confirm", node, existing });
        }
        // A node already saved with the same address and key keeps its
        // pairing time and history; the merge only fills new fields.
        useLocalNodesStore.getState().addNode(existing ? { ...node, pairedAt: existing.pairedAt } : node);
        onDone(node.deviceId);
      })
      .catch(() => {});
    return () => ctrl.abort();
  }, [shared, onDone]);

  return (
    <Modal open onClose={() => onDone(null)} title={t("title")} size="sm">
      {phase.kind === "probing" ? (
        <p className="flex items-center gap-2 text-sm text-text-secondary">
          <Loader2 size={14} className="animate-spin" aria-hidden="true" />
          {t("probing", { name: shared.name })}
        </p>
      ) : phase.kind === "failed" ? (
        <div className="space-y-3">
          <p role="alert" className="text-sm text-status-error">
            {phase.reason === "otherNode"
              ? t("otherNode", { name: shared.name })
              : t("unreachable", { name: shared.name })}
          </p>
          <Button variant="secondary" onClick={() => onDone(null)}>
            {t("close")}
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-text-secondary">
            {t("replaceMessage", { name: phase.existing.name })}
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => onDone(null)}>
              {t("keep")}
            </Button>
            <Button
              onClick={() => {
                useLocalNodesStore.getState().addNode({ ...phase.node, pairedAt: phase.existing.pairedAt });
                onDone(phase.node.deviceId);
              }}
            >
              {t("replace")}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

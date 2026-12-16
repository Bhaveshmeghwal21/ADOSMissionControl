"use client";

/**
 * @module config/BackupCard
 * @description Back up and restore everything this browser holds: flight
 * history, registries, settings and working state, optionally with telemetry
 * recordings and with the paired nodes (which carry their access keys, so
 * they are off unless the operator asks).
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Archive, FolderInput } from "lucide-react";
import { Button } from "@/components/ui/button";
import { exportBackup } from "@/lib/backup/exporter";
import { importBackup } from "@/lib/backup/importer";

export function BackupCard() {
  const t = useTranslations("data.backup");
  const [includeRecordings, setIncludeRecordings] = useState(false);
  const [includeNodes, setIncludeNodes] = useState(false);
  const [busy, setBusy] = useState(false);

  async function exportNow() {
    setBusy(true);
    try {
      await exportBackup({ includeRecordings, includeNodes });
    } finally {
      setBusy(false);
    }
  }

  function restore() {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".zip";
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      const result = await importBackup(file);
      window.alert(
        result.errors.length > 0
          ? t("restoreErrors", { errors: result.errors.join("\n") })
          : t("restoreDone", {
              stores: result.storesRestored,
              records: result.recordsMerged,
              nodes: result.nodesRestored,
            }),
      );
      window.location.reload();
    };
    input.click();
  }

  return (
    <section className="space-y-3 rounded border border-border-default bg-bg-secondary p-4">
      <div>
        <h3 className="text-sm font-medium text-text-primary">{t("title")}</h3>
        <p className="text-xs text-text-secondary">{t("description")}</p>
      </div>
      <label className="flex items-center gap-2 text-xs text-text-primary">
        <input
          type="checkbox"
          checked={includeRecordings}
          onChange={(e) => setIncludeRecordings(e.target.checked)}
        />
        {t("includeRecordings")}
      </label>
      <label className="flex items-center gap-2 text-xs text-text-primary">
        <input
          type="checkbox"
          checked={includeNodes}
          onChange={(e) => setIncludeNodes(e.target.checked)}
        />
        {t("includeNodes")}
      </label>
      <div className="flex flex-wrap gap-2">
        <Button icon={<Archive size={14} />} onClick={() => void exportNow()} loading={busy}>
          {t("export")}
        </Button>
        <Button variant="secondary" icon={<FolderInput size={14} />} onClick={restore}>
          {t("restore")}
        </Button>
      </div>
    </section>
  );
}

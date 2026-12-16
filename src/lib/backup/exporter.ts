/**
 * Full archive backup — exports the operator's IndexedDB stores to a ZIP file,
 * optionally with telemetry recordings and with this browser's paired nodes.
 *
 * @module backup/exporter
 * @license GPL-3.0-only
 */

import { get as idbGet, keys as idbKeys } from "idb-keyval";
import { downloadBlob } from "@/lib/download";
import { useLocalNodesStore } from "@/stores/local-nodes-store";

/**
 * Every IndexedDB key a backup carries, and the only keys a restore writes:
 * flight history and its registries, plus the persisted working state (the
 * mission, fence, rally points, planner settings and drone names). Caches and
 * device identity are deliberately absent. The recordings index is exported
 * only alongside the recordings it lists.
 */
export const BACKUP_STORE_KEYS = [
  "altcmd:flight-history",
  "altcmd:flight-history-tombstones",
  "altcmd:settings",
  "altcmd:operator-profile",
  "altcmd:aircraft-registry",
  "altcmd:battery-registry",
  "altcmd:equipment-registry",
  "altcmd:recordings-index",
  "altcmd:plan-library",
  "altcmd:loadouts",
  "altcmd:mission-store",
  "altcmd:geofence-store",
  "altcmd:rally-store",
  "altcmd:planner-store",
  "altcmd:drone-metadata",
] as const;

/** Archive path of the paired-nodes entry. It holds each node's access key,
 * so it is written only when the operator asks for it. */
export const LOCAL_NODES_ENTRY = "local-nodes.json";

const RECORDINGS_INDEX_KEY = "altcmd:recordings-index";

export interface BackupOptions {
  /** Telemetry recordings (large). */
  includeRecordings?: boolean;
  /** Paired nodes, access keys included. */
  includeNodes?: boolean;
}

/** Build the backup archive. */
export async function buildBackup({
  includeRecordings = false,
  includeNodes = false,
}: BackupOptions = {}): Promise<Blob> {
  // jszip is loaded on first use so it stays out of every route's first-load bundle.
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();

  zip.file(
    "manifest.json",
    JSON.stringify({
      version: 1,
      exportedAt: new Date().toISOString(),
      app: "ADOS Mission Control",
      includesRecordings: includeRecordings,
      includesNodes: includeNodes,
    }, null, 2),
  );

  for (const key of BACKUP_STORE_KEYS) {
    if (key === RECORDINGS_INDEX_KEY && !includeRecordings) continue;
    try {
      const data = await idbGet(key);
      if (data !== undefined) {
        const filename = key.replace("altcmd:", "") + ".json";
        zip.file(`stores/${filename}`, JSON.stringify(data, null, 2));
      }
    } catch {
      // Skip inaccessible stores
    }
  }

  if (includeNodes) {
    zip.file(
      `stores/${LOCAL_NODES_ENTRY}`,
      JSON.stringify(useLocalNodesStore.getState().nodes, null, 2),
    );
  }

  if (includeRecordings) {
    const allKeys = await idbKeys();
    const recordingKeys = allKeys.filter(
      (k) => typeof k === "string" && k.startsWith("altcmd:recording:"),
    );
    for (const key of recordingKeys) {
      try {
        const data = await idbGet(key);
        if (data !== undefined) {
          const id = (key as string).replace("altcmd:recording:", "");
          zip.file(`recordings/${id}.json`, JSON.stringify(data));
        }
      } catch {
        // Skip
      }
    }
  }

  return zip.generateAsync({ type: "blob", compression: "DEFLATE" });
}

/** Build the backup archive and download it. */
export async function exportBackup(options: BackupOptions = {}): Promise<void> {
  const blob = await buildBackup(options);
  downloadBlob(blob, `ados-backup-${new Date().toISOString().slice(0, 10)}.zip`);
}

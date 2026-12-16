/**
 * History store — central source of truth for all flight records.
 *
 * Holds mock seed data + live-recorded flights + real log entries.
 * @license GPL-3.0-only
 */

import { create } from "zustand";
import { get as idbGet, set as idbSet, del as idbDel, keys as idbKeys } from "idb-keyval";
import type { FlightRecord } from "@/lib/types";
import { createIdbStoreLoader } from "@/lib/idb-store-loader";

const IDB_HISTORY_KEY = "altcmd:flight-history";
/** Written by earlier builds; removed on load. */
const IDB_RETIRED_TOMBSTONES_KEY = "altcmd:flight-history-tombstones";
const IDB_RECORDINGS_PREFIX = "altcmd:recording:";
const IDB_RECORDINGS_INDEX = "altcmd:recordings-index";
/** On-board log entry received via LOG_ENTRY (msg 118). */
export interface LogEntry {
  id: number;
  numLogs: number;
  lastLogId: number;
  size: number;
  /** Seconds since 1970 UTC, or 0 if unavailable. */
  timeUtc: number;
}

/** Active log download progress. */
export interface LogDownloadState {
  logId: number;
  totalSize: number;
  receivedBytes: number;
  data: Uint8Array;
}

interface HistoryState {
  records: FlightRecord[];
  logEntries: Map<string, LogEntry[]>;
  logDownload: LogDownloadState | null;
  isLoadingLogList: boolean;
  isDownloadingLog: boolean;
  _seeded: boolean;

}

interface HistoryActions {
  /** One-time init from mock/history.ts seed data. */
  initWithSeedData: (records: FlightRecord[]) => void;
  /**
   * Add a new flight record (cap at 500).
   * A record whose id is already stored is left alone; returns false then.
   */
  addRecord: (record: FlightRecord) => boolean;
  /** Patch an existing record by id. Sets `updatedAt`. Noop if not found. */
  updateRecord: (id: string, patch: Partial<FlightRecord>) => void;
  /** Soft-delete a record (move to trash). */
  removeRecord: (id: string) => void;
  /** Restore a soft-deleted record from trash. */
  restoreRecord: (id: string) => void;
  /** Permanently delete a record (bypasses trash) and drop its media blobs. */
  permanentlyDelete: (id: string) => void;
  /** Permanently delete all trashed records, like {@link permanentlyDelete}. */
  emptyTrash: () => void;
  /**
   * Async: read persisted records once and merge them into memory (stored
   * records win on id conflict). Idempotent; concurrent callers share one read.
   */
  ensureLoaded: () => Promise<void>;
  /** Async: write current records to IndexedDB, after the load completes. */
  persistToIDB: () => Promise<void>;
  /**
   * Async: drop demo flight records (id prefix "demo-") and demo telemetry
   * recordings from memory + IndexedDB, keeping every other record. Used by
   * the History page in demo mode before re-seeding.
   */
  resetDemoData: () => Promise<void>;
  /** Store log entries for a drone from LOG_ENTRY messages. */
  setLogEntries: (droneId: string, entries: LogEntry[]) => void;
  setIsLoadingLogList: (v: boolean) => void;
  startLogDownload: (logId: number, totalSize: number) => void;
  updateLogDownload: (receivedBytes: number, data: Uint8Array) => void;
  completeLogDownload: () => void;
  cancelLogDownload: () => void;
}

const MAX_RECORDS = 500;

/** Drop the stored media blobs of records that are gone for good. */
function deleteMediaBlobs(records: FlightRecord[]): void {
  const keys = records.flatMap((r) => (r.media ?? []).map((m) => m.blobKey));
  for (const key of keys) {
    idbDel(key).catch((err: unknown) => {
      console.warn("[history-store] media blob delete failed", key, err);
    });
  }
}

export const useHistoryStore = create<HistoryState & HistoryActions>((set, get) => ({
  records: [],
  logEntries: new Map(),
  logDownload: null,
  isLoadingLogList: false,
  isDownloadingLog: false,
  _seeded: false,

  initWithSeedData: (records) => {
    if (get()._seeded) return;
    // Merge: keep any IDB-loaded records and append seed records that don't
    // collide by id. This lets demo seed and real persisted history coexist.
    const existing = new Map(get().records.map((r) => [r.id, r] as const));
    for (const r of records) if (!existing.has(r.id)) existing.set(r.id, r);
    const merged = Array.from(existing.values()).sort(
      (a, b) => (b.startTime ?? b.date) - (a.startTime ?? a.date),
    );
    set({ records: merged.slice(0, MAX_RECORDS), _seeded: true });
  },

  addRecord: (record) => {
    if (get().records.some((r) => r.id === record.id)) return false;
    set((s) => ({
      records: [record, ...s.records].slice(0, MAX_RECORDS),
    }));
    return true;
  },

  updateRecord: (id, patch) => {
    set((s) => {
      let changed = false;
      const records = s.records.map((r) => {
        if (r.id !== id) return r;
        changed = true;
        return { ...r, ...patch, updatedAt: Date.now() };
      });
      if (!changed) return s;
      return { records };
    });
  },

  removeRecord: (id) => {
    // Soft-delete: mark as deleted instead of removing.
    set((s) => {
      let changed = false;
      const records = s.records.map((r) => {
        if (r.id !== id || r.deleted) return r;
        changed = true;
        return { ...r, deleted: true, deletedAt: Date.now(), updatedAt: Date.now() };
      });
      if (!changed) return s;
      return { records };
    });
  },

  restoreRecord: (id) => {
    set((s) => {
      let changed = false;
      const records = s.records.map((r) => {
        if (r.id !== id || !r.deleted) return r;
        changed = true;
        return { ...r, deleted: undefined, deletedAt: undefined, updatedAt: Date.now() };
      });
      if (!changed) return s;
      return { records };
    });
  },

  permanentlyDelete: (id) => {
    const doomed = get().records.filter((r) => r.id === id);
    set((s) => ({ records: s.records.filter((r) => r.id !== id) }));
    deleteMediaBlobs(doomed);
  },

  emptyTrash: () => {
    const doomed = get().records.filter((r) => r.deleted);
    set((s) => ({ records: s.records.filter((r) => !r.deleted) }));
    deleteMediaBlobs(doomed);
  },

  ensureLoaded: () => idb.ensureLoaded(),

  // Demo seed records (id prefix "demo-") are reseeded on every demo mode
  // load and must never pollute IDB. Real imports, dataflash logs, and
  // live-hardware flights use other id schemes and persist normally.
  persistToIDB: () =>
    idb.persist(async () => {
      await idbSet(IDB_HISTORY_KEY, get().records.filter((r) => !r.id.startsWith("demo-")));
    }),

  resetDemoData: async () => {
    // Finish the stored-history read first so it cannot land after the
    // rewrite and bring the dropped demo records back into memory.
    await idb.ensureLoaded();
    const keep = (r: FlightRecord) => !r.id.startsWith("demo-");
    try {
      const stored = ((await idbGet(IDB_HISTORY_KEY)) ?? []) as FlightRecord[];
      await idbSet(IDB_HISTORY_KEY, Array.isArray(stored) ? stored.filter(keep) : []);
      // Drop demo telemetry recordings (id prefix "demo-rec-").
      const allKeys = await idbKeys();
      const demoKeys = allKeys.filter(
        (k): k is string =>
          typeof k === "string" && k.startsWith(`${IDB_RECORDINGS_PREFIX}demo-rec-`),
      );
      for (const k of demoKeys) await idbDel(k);
      const index = ((await idbGet(IDB_RECORDINGS_INDEX)) ?? []) as Array<{ id: string }>;
      const filtered = index.filter((r) => !r.id.startsWith("demo-rec-"));
      await idbSet(IDB_RECORDINGS_INDEX, filtered);
    } catch (err) {
      console.warn("[history-store] resetDemoData failed", err);
    }
    set((s) => ({ records: s.records.filter(keep), _seeded: false }));
  },

  setLogEntries: (droneId, entries) => {
    set((s) => {
      const map = new Map(s.logEntries);
      map.set(droneId, entries);
      return { logEntries: map };
    });
  },

  setIsLoadingLogList: (v) => set({ isLoadingLogList: v }),

  startLogDownload: (logId, totalSize) => {
    set({
      logDownload: {
        logId,
        totalSize,
        receivedBytes: 0,
        data: new Uint8Array(totalSize),
      },
      isDownloadingLog: true,
    });
  },

  updateLogDownload: (receivedBytes, data) => {
    set((s) => {
      if (!s.logDownload) return s;
      return {
        logDownload: { ...s.logDownload, receivedBytes, data },
      };
    });
  },

  completeLogDownload: () => {
    set({ logDownload: null, isDownloadingLog: false });
  },

  cancelLogDownload: () => {
    set({ logDownload: null, isDownloadingLog: false });
  },
}));

/** A stored record without the sync flag earlier builds kept on it. */
function withoutRetiredFields(r: FlightRecord): FlightRecord {
  if (!("cloudSynced" in r)) return r;
  const { cloudSynced: _retired, ...rest } = r as FlightRecord & { cloudSynced?: boolean };
  void _retired;
  return rest;
}

const idb = createIdbStoreLoader("history-store", async () => {
  const stored = (await idbGet(IDB_HISTORY_KEY)) as FlightRecord[] | undefined;
  idbDel(IDB_RETIRED_TOMBSTONES_KEY).catch(() => {});
  if (!stored || !Array.isArray(stored)) return;
  useHistoryStore.setState((s) => {
    // Merge with anything already in memory (a demo seed or a flight armed
    // before the read finished). Stored records win on id conflict.
    const existing = new Map(s.records.map((r) => [r.id, r] as const));
    for (const r of stored) existing.set(r.id, withoutRetiredFields(r));
    const merged = Array.from(existing.values()).sort(
      (a, b) => (b.startTime ?? b.date) - (a.startTime ?? a.date),
    );
    return { records: merged.slice(0, MAX_RECORDS) };
  });
});

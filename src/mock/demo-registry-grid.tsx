"use client";

/**
 * @module DemoRegistryGrid
 * @description The demo-mode registry catalog. The live grid reads the public registry
 * and unreachable under `npm run demo`, so this renders a small fixture of
 * representative extensions and opens the same install / detail pop-up against
 * their parsed manifests — letting the operator explore the full pop-up surface
 * with no backend. The search box, category chips and empty state come from the
 * same `RegistryCatalogBrowser` the live grid renders through, and a card is
 * marked Installed when the demo drone's fixture install list (the one its
 * Extensions tab shows) carries that plugin. Rendered only from
 * `RegistryPluginGrid` when `isDemoMode()`, loaded through `loadDemo`.
 *
 * @license GPL-3.0-only
 */

import { useCallback, useMemo, useState } from "react";
import { useTranslations } from "next-intl";

import { resolveNamedIcon } from "@/lib/icons/icon-registry";
import { PluginInstallDialog } from "@/components/plugins/PluginInstallDialog";
import type {
  InstallManifestSummary,
  InstallSource,
  InstallTargetDrone,
} from "@/components/plugins/install-dialog/types";
import { parseManifestYaml } from "@/lib/plugins/manifest/manifest-parse";
import { toInstallSummary } from "@/components/plugins/transports/manifest-summary";
import { useLocalPluginInstallsStore } from "@/stores/local-plugin-installs-store";
import type { RegistryPluginRow } from "@/lib/plugins/registry-row";
import {
  DEMO_REGISTRY_ENTRIES,
  type DemoRegistryEntry,
} from "./first-party-registry";
import { getDemoDronePluginInstalls } from "./mock-plugins";

import {
  RegistryCatalogBrowser,
  RegistryInstalledPill,
} from "@/components/dashboard/drone-plugins/RegistryCatalogBrowser";

const DEMO_ROWS: ReadonlyArray<RegistryPluginRow> = DEMO_REGISTRY_ENTRIES.map(
  (e) => e.row,
);
const DEMO_ENTRY_BY_ID: ReadonlyMap<string, DemoRegistryEntry> = new Map(
  DEMO_REGISTRY_ENTRIES.map((e) => [e.row.plugin_id, e]),
);

interface PendingInstall {
  manifest: InstallManifestSummary;
  manifestHash: string;
  source: Extract<InstallSource, { kind: "registry" }>;
}

export function DemoRegistryGrid({
  target = null,
}: {
  target?: InstallTargetDrone | null;
}) {
  const [pending, setPending] = useState<PendingInstall | null>(null);
  const deviceId = target?.deviceId ?? null;

  // Installed = the demo drone's fixture installs (what its Extensions tab
  // lists) plus anything installed locally on it during this session.
  const localInstalls = useLocalPluginInstallsStore((s) => s.installs);
  const installedIds = useMemo(() => {
    const ids = new Set<string>();
    if (deviceId) {
      for (const p of getDemoDronePluginInstalls(deviceId)) ids.add(p.pluginId);
    }
    for (const i of localInstalls) {
      if (i.deviceId === deviceId) ids.add(i.pluginId);
    }
    return ids;
  }, [deviceId, localInstalls]);

  const open = useCallback((entry: DemoRegistryEntry) => {
    const parsed = parseManifestYaml(entry.manifestYaml);
    // Demo mode has no archive bytes to verify — the fixture stands in for an
    // archive that verified under its signer key, so the pop-up renders the
    // same badge row a real first-party install produces. Every non-demo path
    // derives this from `verifyArchiveSignature` instead.
    const manifest = toInstallSummary(parsed, entry.archiveSha256, {
      signatureState: "verified",
      signerId: entry.signerKeyId,
      archiveSha256: entry.archiveSha256,
    });
    setPending({
      manifest,
      manifestHash: entry.archiveSha256,
      source: {
        kind: "registry",
        url: entry.downloadUrl,
        expectedSha256: entry.archiveSha256,
        pluginId: entry.row.plugin_id,
        version: entry.row.latest_version,
      },
    });
  }, []);

  return (
    <RegistryCatalogBrowser
      rows={DEMO_ROWS}
      renderCard={(row) => {
        const entry = DEMO_ENTRY_BY_ID.get(row.plugin_id);
        if (!entry) return null;
        return (
          <DemoCard
            key={row.plugin_id}
            entry={entry}
            installed={installedIds.has(row.plugin_id)}
            onOpen={open}
          />
        );
      }}
    >
      <PluginInstallDialog
        open={pending !== null}
        onClose={() => setPending(null)}
        targetDevice={target}
        initialManifest={pending?.manifest}
        initialManifestHash={pending?.manifestHash}
        initialSource={pending?.source}
      />
    </RegistryCatalogBrowser>
  );
}

function DemoCard({
  entry,
  installed,
  onOpen,
}: {
  entry: DemoRegistryEntry;
  installed: boolean;
  onOpen: (entry: DemoRegistryEntry) => void;
}) {
  const t = useTranslations("pluginRegistry.browse");
  const { row } = entry;
  const Icon = resolveNamedIcon(row.icon);

  return (
    <li className="h-full" data-plugin-id={row.plugin_id}>
      <div
        role="button"
        tabIndex={0}
        onClick={() => onOpen(entry)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onOpen(entry);
          }
        }}
        aria-label={`${t("card.viewDetails")} — ${row.name}`}
        className="flex h-full cursor-pointer flex-col gap-2 rounded-lg border border-border-default bg-bg-secondary p-3 transition-colors hover:border-border-strong hover:bg-bg-tertiary/40 focus:outline-none focus-visible:ring-1 focus-visible:ring-accent-primary"
      >
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-accent-primary/40 bg-accent-primary/10 text-accent-primary">
            <Icon className="h-5 w-5" aria-hidden />
          </div>
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <h4 className="truncate text-sm font-medium text-text-primary">
                {row.name}
              </h4>
              <span className="text-xs text-text-tertiary">
                v{row.latest_version}
              </span>
              {installed && <RegistryInstalledPill />}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded-md border border-border-default/50 bg-bg-tertiary/50 px-2 py-0.5 text-[11px] text-text-secondary">
                {t(`category.${row.category}`)}
              </span>
            </div>
          </div>
        </div>
        <p className="line-clamp-2 text-xs text-text-secondary">
          {row.description}
        </p>
        <p className="mt-auto truncate text-[11px] text-text-tertiary">
          {t("card.byAuthor", { author: row.author_id })}
        </p>
      </div>
    </li>
  );
}

"use client";

/**
 * @module DronePluginsList
 * @description The list body of the per-drone Plugins tab. Renders one
 * `<DronePluginCard>` per install row the node reports in its own install
 * list (`GET /api/plugins`). In demo mode it surfaces fixture installs from
 * `mock-plugins.ts`.
 *
 * @license GPL-3.0-only
 */

import { useEffect, useMemo, useRef } from "react";
import { useTranslations } from "next-intl";

import { isDemoMode } from "@/lib/utils";
import { useUiStore } from "@/stores/ui-store";
import { useNodePluginList } from "@/hooks/use-node-plugin-list";
import { useDemoModule } from "@/lib/demo/load";
import type {
  PluginInstallStatus,
  PluginSource,
} from "@/lib/plugins/types";

import {
  DronePluginCard,
  type DronePluginCardData,
} from "./DronePluginCard";

interface DronePluginsListProps {
  /** Drone the list is scoped to. */
  agentId: string;
  /** Optional class on the list wrapper. */
  className?: string;
  /** Render fallback when the list is empty. */
  emptyState?: React.ReactNode;
}

/** Reverse-DNS-style plugin id (matches the agent-side validator).
 *  Anchored on both ends so a tampered heartbeat cannot smuggle
 *  HTML, control characters, or shell metacharacters into the
 *  rendered name. */
const PLUGIN_ID_RE = /^[a-z0-9][a-z0-9._-]{1,127}$/;

const PLUGIN_SOURCES: readonly PluginSource[] = [
  "local_file",
  "git_url",
  "registry",
  "builtin",
  "agent_webapp",
];

export function DronePluginsList({
  agentId,
  className,
  emptyState,
}: DronePluginsListProps) {
  const t = useTranslations("dronePlugins");

  const demo = isDemoMode();
  const demoPlugins = useDemoModule("plugins", demo);
  // The node's own install list over the LAN, when it is LAN-paired.
  const lanInstalls = useNodePluginList(agentId);

  // In demo mode the list reads from a static fixture set so the per-
  // drone tab is observable without a node. The mock module exposes a
  // shape compatible with the production card.
  const cards = useMemo<DronePluginCardData[]>(() => {
    if (demo) {
      if (!demoPlugins) return [];
      const summaries = demoPlugins.getDemoDronePluginSummaries(agentId);
      const rows = demoPlugins.getDemoDronePluginInstalls(agentId);
      return summaries.map((s, i) => ({
        ...s,
        installId: rows[i]?.installId ?? `demo-install-${i}`,
        deviceId: agentId,
        failureReason: rows[i]?.failureReason,
      }));
    }
    // The plugin_id regex bounds the surface area against a tampered
    // response: any id outside the canonical reverse-DNS plugin namespace is
    // dropped before it reaches the render path.
    const seen = new Set<string>();
    const fromLan: DronePluginCardData[] = [];
    for (const install of lanInstalls ?? []) {
      if (!PLUGIN_ID_RE.test(install.plugin_id) || seen.has(install.plugin_id)) {
        continue;
      }
      seen.add(install.plugin_id);
      const source = PLUGIN_SOURCES.find((s) => s === install.source);
      fromLan.push({
        pluginId: install.plugin_id,
        version: install.version,
        name: install.plugin_id,
        source: source ?? "agent_webapp",
        signerId: install.signer_id ?? undefined,
        // The host reports `failed` for a plugin it stopped (a tamper, a
        // revoked signer); the card renders that as its error state.
        status: (install.status === "failed" ? "crashed" : install.status) as PluginInstallStatus,
        halves: ["agent"],
        installId: `lan:${install.plugin_id}`,
        deviceId: agentId,
        failureReason: install.failure_reason ?? undefined,
        updateAvailable: install.update_available?.version,
        // Model-delivery outcome for the plugin's declared models
        // (resolved / needs-model / verify-failed).
        modelStatus: install.model_status ?? undefined,
        // Readiness of the plugin's declared services.
        serviceStatus: install.service_status ?? undefined,
      });
    }
    return fromLan;
  }, [agentId, lanInstalls, demo, demoPlugins]);

  // Plugins whose signer was revoked while armed: the host disables them
  // on disarm. Only the node's own LAN list carries the flag.
  const revocationPending = useMemo(
    () =>
      new Set(
        (lanInstalls ?? []).filter((i) => i.revocation_pending).map((i) => i.plugin_id),
      ),
    [lanInstalls],
  );
  // Loading only while the demo fixtures are in flight.
  if (demo && !demoPlugins && cards.length === 0) {
    return (
      <p className="py-8 text-center text-xs text-text-tertiary">
        {t("loading")}
      </p>
    );
  }

  if (cards.length === 0) return emptyState;

  return (
    <PluginCardList
      cards={cards}
      className={className}
      revocationPending={revocationPending}
      revocationLabel={t("revocationPending")}
      failureLabel={(reason) =>
        reason.startsWith("tampered")
          ? t("failureTampered")
          : reason.startsWith("signer_revoked")
            ? t("failureSignerRevoked")
            : t("failureReason", { reason })
      }
    />
  );
}

const RING_CLASSES = ["ring-2", "ring-accent-primary/60", "rounded-lg"];

/** Renders the card list and reveals the plugin a deep-link (e.g. a
 * plugin-owned camera's "Managed by" link) asked to surface, scrolling it into
 * view and briefly highlighting it. */
function PluginCardList({
  cards,
  className,
  revocationPending,
  revocationLabel,
  failureLabel,
}: {
  cards: DronePluginCardData[];
  className?: string;
  revocationPending: ReadonlySet<string>;
  revocationLabel: string;
  failureLabel: (reason: string) => string;
}) {
  const listRef = useRef<HTMLUListElement>(null);
  const pendingPluginId = useUiStore((s) => s.pendingPluginId);
  const setPendingPluginId = useUiStore((s) => s.setPendingPluginId);
  // The ring's removal outlives the effect run that adds it: clearing
  // `pendingPluginId` re-runs the effect straight away, and a cleanup there
  // cancelled the removal and left the ring on for good. Cleared on unmount.
  const ring = useRef<{ el: HTMLElement; timer: ReturnType<typeof setTimeout> } | null>(null);

  useEffect(
    () => () => {
      if (ring.current) clearTimeout(ring.current.timer);
    },
    [],
  );

  useEffect(() => {
    if (!pendingPluginId) return;
    const el = Array.from(listRef.current?.children ?? []).find(
      (c) => (c as HTMLElement).dataset.pluginId === pendingPluginId,
    ) as HTMLElement | undefined;
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    if (ring.current) {
      clearTimeout(ring.current.timer);
      ring.current.el.classList.remove(...RING_CLASSES);
    }
    el.classList.add(...RING_CLASSES);
    setPendingPluginId(null);
    ring.current = {
      el,
      timer: setTimeout(() => {
        el.classList.remove(...RING_CLASSES);
        ring.current = null;
      }, 2000),
    };
  }, [pendingPluginId, cards, setPendingPluginId]);

  return (
    <ul
      ref={listRef}
      data-testid="drone-plugins-list"
      className={className ?? "flex flex-col gap-2"}
    >
      {cards.map((c) => (
        <li key={c.installId} data-plugin-id={c.pluginId}>
          {revocationPending.has(c.pluginId) && (
            <span
              data-testid="revocation-pending-badge"
              className="mb-1 inline-block text-[10px] px-1.5 py-0.5 bg-status-warning/10 text-status-warning border border-status-warning/40"
            >
              {revocationLabel}
            </span>
          )}
          <DronePluginCard install={c} />
          {c.failureReason && (
            <p
              data-testid="plugin-failure-reason"
              className="mt-1 break-words text-[11px] text-status-error"
            >
              {failureLabel(c.failureReason)}
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}

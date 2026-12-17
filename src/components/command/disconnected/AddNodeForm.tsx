"use client";

/**
 * @module AddNodeForm
 * @description Entry point for adding any ADOS node (drone, ground station,
 * future compute) to the GCS, in three tabs: On this network (discovered
 * nodes plus a hostname / IP / URL field), Tailscale (the node's
 * `https://<node>.<tailnet>.ts.net` address) and This computer. Every tab
 * probes through one path; after a successful probe the downstream
 * `ProbeResultCard` writes the durable apiKey via `pairLocally`.
 * @license GPL-3.0-only
 */

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { AlertTriangle, Laptop, Loader2, X } from "lucide-react";
import { useBrowserIdentityStore } from "@/stores/browser-identity-store";
import { useLocalNodesStore } from "@/stores/local-nodes-store";
import { isLoopbackHost } from "@/lib/nodes/loopback";
import { isTailnetHostname } from "@/lib/agent/host-validation";
import { isElectron } from "@/lib/utils";
import { usePairDialogStore } from "@/stores/pair-dialog-store";
import { useDiscoveredAgents } from "@/hooks/use-discovered-agents";
import { useToast } from "@/components/ui/toast";
import { Tabs, tabButtonId } from "@/components/ui/tabs";
import { ProbeResultCard } from "./ProbeResultCard";
import { LanAddSection } from "./LanAddSection";
import { TailscaleAddSection } from "./TailscaleAddSection";
import { useNodeProbe } from "./use-node-probe";

interface AddNodeFormProps {
  /** Called after a successful local pair. Parent may navigate. */
  onPaired?: (deviceId: string) => void;
}

export type AddNodeTab = "lan" | "tailscale" | "thisComputer";

/** Where a ground station served from this computer answers. */
export const LOCAL_GROUND_STATION_URL = "http://127.0.0.1:8080";

/** The install line for one, in the form the project's README publishes. */
export const LOCAL_GROUND_STATION_INSTALL =
  "curl -sSL https://raw.githubusercontent.com/altnautica/ADOSDroneAgent/main/scripts/install.sh | sudo bash -s -- --profile ground_station";

const PANEL_ID = "add-node-panel";

/** Whether this page is served from this computer (or is the desktop app), in
 * which case a probe of the local agent costs nothing and needs no permission
 * prompt. On the hosted site the probe waits for the button, because the
 * browser's private-network prompt should follow a user gesture and a visitor
 * with no agent should never see it. */
export function shouldAutoProbeLocal(): boolean {
  if (isElectron()) return true;
  if (typeof window === "undefined") return false;
  return isLoopbackHost(window.location.origin);
}

/** The tab a pre-filled target belongs on: a tailnet name on Tailscale, this
 * computer on This computer, anything else on the network tab. */
export function tabForTarget(target: string): AddNodeTab {
  if (isLoopbackHost(target)) return "thisComputer";
  try {
    const url = new URL(/^https?:\/\//i.test(target) ? target : `http://${target}`);
    if (isTailnetHostname(url.hostname)) return "tailscale";
  } catch {
    // Not URL-shaped: the network tab's field reports why on probe.
  }
  return "lan";
}

export function AddNodeForm({ onPaired }: AddNodeFormProps) {
  const t = useTranslations("command.addNode");
  const { toast } = useToast();
  const [tab, setTab] = useState<AddNodeTab>("lan");
  const [input, setInput] = useState("");
  const { probing, probe, probeError, localMissing, probeTarget, clearProbe, clearError } =
    useNodeProbe();
  // Auto-probing is one shot per page: a visitor who is not running a ground
  // station should not pay for a probe on every re-render, and on the hosted
  // site the probe never runs unprompted at all (see the effect below).
  const autoProbed = useRef(false);

  useEffect(() => {
    return () => {
      // An aborted probe never clears `probing`. Let a remount (React's
      // development double mount, or a dialog reopened mid-probe) run the
      // auto-probe again instead of leaving the field disabled for good.
      autoProbed.current = false;
    };
  }, []);

  useDiscoveredAgents();

  // A target picked from a discovery list or carried by a pair link arrives
  // pre-loaded on the tab it belongs to, and is probed straight away —
  // probing is read-only, and it is exactly what the click asked for.
  const prefillHost = usePairDialogStore((s) => s.prefillHost);
  const consumePrefillHost = usePairDialogStore((s) => s.consumePrefillHost);
  // Put the field and tab in step with a new pre-loaded target while
  // rendering (React's adjust-state-on-change pattern); the effect below
  // consumes it and starts the probe.
  const [appliedPrefill, setAppliedPrefill] = useState<string | null>(null);
  if (prefillHost !== appliedPrefill) {
    setAppliedPrefill(prefillHost);
    if (prefillHost) {
      setTab(tabForTarget(prefillHost));
      setInput(prefillHost);
    }
  }

  // Probe this computer once, and only where that is free: served from a
  // loopback origin, or in the desktop app.
  useEffect(() => {
    if (autoProbed.current) return;
    autoProbed.current = true;
    if (!shouldAutoProbeLocal()) return;
    if (useLocalNodesStore.getState().nodes.some((n) => isLoopbackHost(n.hostname))) {
      // Already paired with this computer: nothing to discover.
      return;
    }
    void probeTarget(LOCAL_GROUND_STATION_URL);
  }, [probeTarget]);
  useEffect(() => {
    if (!prefillHost) return;
    consumePrefillHost();
    void probeTarget(prefillHost);
  }, [prefillHost, consumePrefillHost, probeTarget]);

  const localNodeCount = useLocalNodesStore((s) => s.nodes.length);
  const warningDismissedAt = useBrowserIdentityStore((s) => s.localPairWarningDismissedAt);
  const dismissWarning = useBrowserIdentityStore((s) => s.dismissLocalPairWarning);
  const showFirstPairWarning = localNodeCount === 0 && warningDismissedAt === 0;

  if (probe) {
    return (
      <ProbeResultCard
        probe={probe}
        onPaired={(deviceId) => {
          // Plain-words confirmation that outlives this page. A drone is
          // named a drone; any other profile is named by name.
          toast(
            probe.profile === "drone" ? t("pairSuccess") : t("pairSuccessNode", { name: probe.name }),
            "success",
          );
          clearProbe();
          setInput("");
          onPaired?.(deviceId);
        }}
        onCancel={clearProbe}
      />
    );
  }

  const onInput = (value: string) => {
    setInput(value);
    clearError();
  };
  const onProbe = (target: string) => void probeTarget(target);

  return (
    <div className="space-y-4">
      {showFirstPairWarning && (
        <div className="flex items-start gap-3 p-3 bg-status-warning/10 border border-status-warning/30 rounded-lg text-xs text-text-secondary">
          <AlertTriangle size={14} className="mt-0.5 shrink-0 text-status-warning" />
          <div className="flex-1 space-y-1">
            <p className="font-medium text-text-primary">{t("firstPairWarning.title")}</p>
            <p className="text-text-tertiary leading-relaxed">{t("firstPairWarning.body")}</p>
          </div>
          <button
            onClick={dismissWarning}
            className="shrink-0 inline-flex items-center gap-1 px-2 py-1 text-[10px] font-medium text-text-secondary hover:text-text-primary transition-colors"
          >
            {t("firstPairWarning.dismiss")}
            <X size={10} />
          </button>
        </div>
      )}

      <Tabs
        label={t("title")}
        activeTab={tab}
        onChange={(id) => {
          setTab(id as AddNodeTab);
          setInput("");
          clearError();
        }}
        tabs={[
          { id: "lan", label: t("tabs.lan"), panelId: PANEL_ID },
          { id: "tailscale", label: t("tabs.tailscale"), panelId: PANEL_ID },
          { id: "thisComputer", label: t("tabs.thisComputer"), panelId: PANEL_ID },
        ]}
      />

      <div id={PANEL_ID} role="tabpanel" aria-labelledby={tabButtonId(tab)} className="space-y-3">
        {tab === "lan" ? (
          <LanAddSection input={input} onInput={onInput} probing={probing} onProbe={onProbe} />
        ) : tab === "tailscale" ? (
          <TailscaleAddSection input={input} onInput={onInput} probing={probing} onProbe={onProbe} />
        ) : (
          // A ground station installed on this computer answers 127.0.0.1, and
          // the hosted GCS reaches it directly.
          <div className="p-5 bg-bg-secondary border border-border-default rounded-lg space-y-2">
            <button
              onClick={() => onProbe(LOCAL_GROUND_STATION_URL)}
              disabled={probing}
              className="px-3 py-2 text-xs font-medium bg-accent-primary text-accent-foreground rounded hover:bg-accent-primary/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-1.5"
            >
              {probing ? <Loader2 size={12} className="animate-spin" /> : <Laptop size={12} />}
              {t("useThisComputer")}
            </button>
            <p className="text-[10px] text-text-tertiary">{t("useThisComputerHint")}</p>
          </div>
        )}

        {localMissing && (
          <div className="rounded border border-border-default/60 bg-bg-tertiary/40 px-3 py-2 space-y-1">
            <p className="text-[11px] text-text-secondary">{t("noLocalAgent")}</p>
            <code className="block overflow-x-auto font-mono text-[10px] text-text-primary">
              {LOCAL_GROUND_STATION_INSTALL}
            </code>
          </div>
        )}

        {probeError && (
          <p role="alert" aria-live="polite" className="text-xs text-status-error">
            {probeError}
          </p>
        )}
      </div>
    </div>
  );
}

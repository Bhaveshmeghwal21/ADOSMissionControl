"use client";

/**
 * @module node-detail/NodeHeaderChips
 * @description The node-detail header's live status chips, each its own
 * component so the fast-changing input it subscribes to re-renders only the
 * chip, not the whole panel and its active surface:
 *
 * - `NodeConnectChip` keeps this node's agent connected (`useNodeConnect`) and
 *   shows when the last connect failed. It reads the fleet node list, which is
 *   rebuilt on every registry update (FC telemetry rate).
 * - `NodeSimChip` marks a node whose agent reports it runs against a simulator.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { PlugZap } from "lucide-react";
import { useFleetNodes } from "@/hooks/use-fleet-nodes";
import {
  selectDeviceCapabilities,
  useAgentCapabilitiesStore,
} from "@/stores/agent-capabilities";
import { useNodeConnect } from "./use-node-connect";

/** Connects the node's agent while the panel shows it; visible from every
 * tab when the last connect did not reach the agent. Retried on its own; the
 * button retries now. */
export function NodeConnectChip({ focusDeviceId }: { focusDeviceId: string | null }) {
  const t = useTranslations("dronePanel");
  const tRoot = useTranslations();
  const fleetNodes = useFleetNodes();
  const focusEntry = fleetNodes.find((n) => n.deviceId === focusDeviceId) ?? null;
  const { connectFailing, retryNow } = useNodeConnect(focusDeviceId, focusEntry);
  if (!connectFailing) return null;
  return (
    <span className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded border border-status-error/40 bg-status-error/10 px-1.5 py-0.5 text-[10px] font-medium text-status-error">
      <PlugZap size={11} aria-hidden="true" />
      {tRoot("nodeConsole.hero.offline")}
      <button
        type="button"
        onClick={retryNow}
        className="underline underline-offset-2 hover:text-status-error/80 cursor-pointer"
      >
        {t("retryConnect")}
      </button>
    </span>
  );
}

/**
 * Marks a node whose agent reports `sim: true`, so simulated telemetry is
 * never mistaken for a real airframe. Hidden when the agent reports false or
 * no status has arrived yet; every agent status carries the flag.
 */
export function NodeSimChip({ focusDeviceId }: { focusDeviceId: string | null }) {
  const t = useTranslations("dronePanel");
  const sim = useAgentCapabilitiesStore(
    (s) => selectDeviceCapabilities(s, focusDeviceId)?.sim === true,
  );
  if (!sim) return null;
  return (
    <span
      className="flex shrink-0 items-center whitespace-nowrap rounded border border-accent-primary/40 bg-accent-primary/10 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-accent-primary"
      title={t("simChipTitle")}
    >
      {t("simChip")}
    </span>
  );
}

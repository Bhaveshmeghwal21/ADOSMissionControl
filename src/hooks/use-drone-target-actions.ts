"use client";

/**
 * @module use-drone-target-actions
 * @description Per-drone plugin TARGET-ACTION contributions. Mirrors
 * `use-drone-skill-contributions`: it reads the drone's plugin install rows
 * from its agent and surfaces each plugin's `targetActions[]` so the cockpit
 * registers them into the shared target-action registry — the popup then
 * lists them beside the built-in actions. In demo mode it returns a mock so the popup shows a cross-plugin
 * action with no backend. Before the denorm lands (or with no contributing
 * plugin) it returns `[]`, exactly as the flight-skill hook degrades.
 *
 * @license GPL-3.0-only
 */

import { useMemo } from "react";

import { isDemoMode } from "@/lib/utils";
import { useLocalAgentPlugins } from "@/hooks/use-local-agent-plugins";
import { useDemoModule } from "@/lib/demo/load";
import type { DroneTargetActionContribution } from "@/lib/skills/target-actions";

/** One `targetActions[]` entry on an install row. */
interface TargetActionRow {
  id?: string;
  label?: string;
  icon?: string;
  order?: number;
  appliesToClass?: string;
  designate?: boolean;
  configKey?: string;
  configValue?: boolean;
  defaultKey?: string;
}

export function useDroneTargetActions(
  agentId: string | undefined,
): DroneTargetActionContribution[] {
  // The agent's /plugins detail carries each plugin's target actions.
  const localDetail = useLocalAgentPlugins(agentId ?? null);
  const demo = isDemoMode();
  const demoPlugins = useDemoModule("plugins", demo);

  return useMemo(() => {
    if (!agentId) return [];
    if (demo) return demoPlugins?.getDemoDroneTargetActions(agentId) ?? [];

    if (!localDetail) return [];

    const out: DroneTargetActionContribution[] = [];
    for (const row of localDetail) {
      if (row.status === "removed") continue;
      const actions: TargetActionRow[] = Array.isArray(row.targetActions) ? row.targetActions : [];
      for (const a of actions) {
        const localId = typeof a.id === "string" ? a.id : "";
        const label = typeof a.label === "string" ? a.label : "";
        if (!localId || !label) continue;
        out.push({
          installId: row.installId,
          pluginId: row.pluginId,
          localId,
          label,
          icon: typeof a.icon === "string" ? a.icon : undefined,
          order: typeof a.order === "number" ? a.order : undefined,
          appliesToClass:
            typeof a.appliesToClass === "string" ? a.appliesToClass : undefined,
          designate: a.designate === true,
          configKey: typeof a.configKey === "string" ? a.configKey : undefined,
          configValue: a.configValue,
          defaultKey: typeof a.defaultKey === "string" ? a.defaultKey : undefined,
        });
      }
    }
    return out;
  }, [agentId, localDetail, demo, demoPlugins]);
}

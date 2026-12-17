"use client";

/**
 * @module UpdateAvailableBadge
 * @description Compact "Update available" badge rendered next to a
 * plugin row inside the per-drone Plugins tab. Renders only when the
 * node's own plugin list reports a newer registry version for the plugin
 * (`update_available` on the agent's plugin entry). Clicking the badge
 * opens the per-plugin update settings drawer via the parent-supplied
 * `onClick` callback.
 *
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";

import { cn } from "@/lib/utils";

interface UpdateAvailableBadgeProps {
  /** Plugin identifier on the agent. */
  pluginId: string;
  /** Version the plugin runs now. */
  currentVersion: string;
  /** Newer version the agent found, or undefined when it is current. */
  latestVersion?: string;
  /** Click handler — opens the update settings drawer in the parent. */
  onClick?: () => void;
  /** Optional class on the badge button. */
  className?: string;
}

export function UpdateAvailableBadge({
  pluginId,
  currentVersion,
  latestVersion,
  onClick,
  className,
}: UpdateAvailableBadgeProps) {
  const t = useTranslations("pluginRegistry.autoUpdate");

  if (!latestVersion) return null;

  const tooltip = t("tooltip", { current: currentVersion, latest: latestVersion });

  return (
    <button
      type="button"
      data-testid={`plugin-update-badge-${pluginId}`}
      title={tooltip}
      aria-label={tooltip}
      onClick={onClick}
      className={cn(
        "inline-flex items-center gap-1 rounded-sm border px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide",
        "border-status-warning/40 bg-status-warning/10 text-status-warning",
        "transition-colors hover:bg-status-warning/20 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-status-warning",
        className,
      )}
    >
      <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-status-warning" />
      <span>{t("badge")}</span>
    </button>
  );
}

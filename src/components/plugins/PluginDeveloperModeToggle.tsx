"use client";

/**
 * @module PluginDeveloperModeToggle
 * @description Settings -> Extensions switch for Developer mode. With it off
 * (the default) Mission Control refuses an unsigned extension archive at
 * install; with it on an unsigned build installs, badge-less.
 *
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";

import { Toggle } from "@/components/ui/toggle";
import { useSettingsStore } from "@/stores/settings-store";

export function PluginDeveloperModeToggle() {
  const t = useTranslations("plugins");
  const on = useSettingsStore((s) => s.pluginDeveloperMode);
  const setOn = useSettingsStore((s) => s.setPluginDeveloperMode);
  return (
    <section className="rounded-md border border-border-default bg-bg-secondary px-4 py-3">
      <Toggle label={t("developerModeLabel")} checked={on} onChange={setOn} />
      <p className="mt-1 max-w-2xl text-xs text-text-tertiary">
        {t("developerModeDescription")}
      </p>
    </section>
  );
}

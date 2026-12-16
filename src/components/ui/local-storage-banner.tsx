/**
 * @module LocalStorageBanner
 * @description Dismissible warning banner that alerts users their data is
 * browser-only. Appears after the 3rd mission save and offers a backup.
 * Re-shows 30 days after a dismiss. Dismiss state persists in IndexedDB via
 * settings-store.
 * @license GPL-3.0-only
 */
"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { AlertTriangle, X, Download } from "lucide-react";
import { useSettingsStore } from "@/stores/settings-store";

export function LocalStorageBanner() {
  const t = useTranslations("common");
  const saveCount = useSettingsStore((s) => s.saveCount);
  const bannerDismissed = useSettingsStore((s) => s.bannerDismissed);
  const bannerDismissedAt = useSettingsStore((s) => s.bannerDismissedAt);
  const dismissBanner = useSettingsStore((s) => s.dismissBanner);
  const [localDismissed, setLocalDismissed] = useState(false);

  // Don't show until 3rd save
  if (saveCount < 3) return null;

  // Don't show if dismissed (but re-show after 30 days)
  const thirtyDays = 30 * 24 * 60 * 60 * 1000;
  if (bannerDismissed && bannerDismissedAt && Date.now() - bannerDismissedAt < thirtyDays) return null;

  // Don't show if locally dismissed this session
  if (localDismissed) return null;

  function handleDismiss() {
    setLocalDismissed(true);
    dismissBanner();
  }

  return (
    <div className="bg-status-warning/10 border-b border-status-warning/20 px-4 py-2 flex items-center justify-between gap-3">
      <div className="flex items-center gap-2 min-w-0">
        <AlertTriangle size={14} className="text-status-warning shrink-0" />
        <p className="text-xs text-text-primary truncate">
          {t("localStorageBanner.warning")}
        </p>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <Link
          href="/config/data"
          className="flex items-center gap-1 text-xs text-accent-primary hover:underline focus-ring"
        >
          <Download size={12} />
          {t("localStorageBanner.backUpNow")}
        </Link>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label={t("close")}
          className="text-text-tertiary hover:text-text-secondary focus-ring"
        >
          <X size={14} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

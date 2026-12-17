"use client";

/**
 * @module whats-new/WhatsNewButton
 * @description Header button for the read-only "What's new" feed. Loads the
 * public changelog once per page, shows a dot while the newest entry is newer
 * than the one this browser last opened, and clears it when the panel opens.
 * @license GPL-3.0-only
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Newspaper } from "lucide-react";
import { Popover } from "@/components/ui/popover";
import { Tooltip } from "@/components/ui/tooltip";
import { fetchWhatsNew, readLastSeen, writeLastSeen } from "@/lib/whats-new";
import { WhatsNewPanel, type WhatsNewFeed } from "./WhatsNewPanel";

export function WhatsNewButton() {
  const t = useTranslations("whatsNew");
  const anchorRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [feed, setFeed] = useState<WhatsNewFeed>({ status: "loading" });
  // Read once on the client; the dot only shows after the feed loads there.
  const [lastSeen, setLastSeen] = useState(() =>
    typeof window === "undefined" ? 0 : readLastSeen(),
  );

  const load = useCallback(() => {
    fetchWhatsNew()
      .then((entries) => setFeed({ status: "ready", entries }))
      .catch(() => setFeed({ status: "error" }));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const newest = feed.status === "ready" ? (feed.entries[0]?.publishedAt ?? 0) : 0;
  const unread = newest > lastSeen;

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (!next) return;
    if (feed.status === "error") {
      setFeed({ status: "loading" });
      load();
    }
    if (unread) {
      writeLastSeen(newest);
      setLastSeen(newest);
    }
  };

  return (
    <>
      <Tooltip content={t("button")} position="bottom">
        <button
          ref={anchorRef}
          type="button"
          onClick={toggle}
          aria-label={unread ? t("buttonUnread") : t("button")}
          aria-expanded={open}
          className="relative text-text-secondary hover:text-text-primary transition-colors"
        >
          <Newspaper size={16} />
          {unread && (
            <span className="absolute -top-1 -right-1 h-2 w-2 rounded-full bg-status-error" />
          )}
        </button>
      </Tooltip>
      <Popover
        anchorRef={anchorRef}
        open={open}
        onOpenChange={setOpen}
        side="bottom"
        align="end"
        ariaLabel={t("title")}
        className="w-[360px] max-h-[480px] overflow-y-auto p-4"
      >
        <WhatsNewPanel feed={feed} />
      </Popover>
    </>
  );
}

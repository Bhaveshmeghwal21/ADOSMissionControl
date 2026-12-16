"use client";

/**
 * @module whats-new/WhatsNewPanel
 * @description The body of the header's "What's new" popover: the latest
 * published release notes, read-only, with each entry's HTML sanitised before
 * it renders. Offline or failed loads say so and link to the full changelog.
 * @license GPL-3.0-only
 */

import { useMemo } from "react";
import { useFormatter, useTranslations } from "next-intl";
import DOMPurify from "dompurify";
import { ExternalLink } from "lucide-react";
import { CHANGELOG_PAGE_URL, type WhatsNewEntry } from "@/lib/whats-new";

export type WhatsNewFeed =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; entries: WhatsNewEntry[] };

function EntryBody({ html }: { html: string }) {
  const clean = useMemo(() => DOMPurify.sanitize(html), [html]);
  return (
    <div
      className="text-xs text-text-secondary leading-relaxed [&_a]:text-accent-primary [&_a]:underline [&_ul]:list-disc [&_ul]:pl-4 [&_ol]:list-decimal [&_ol]:pl-4 [&_p]:my-1 [&_code]:font-mono"
      dangerouslySetInnerHTML={{ __html: clean }}
    />
  );
}

function ChangelogLink() {
  const t = useTranslations("whatsNew");
  return (
    <a
      href={CHANGELOG_PAGE_URL}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 text-xs text-accent-primary hover:underline"
    >
      {t("openChangelog")}
      <ExternalLink size={12} />
    </a>
  );
}

export function WhatsNewPanel({ feed }: { feed: WhatsNewFeed }) {
  const t = useTranslations("whatsNew");
  const format = useFormatter();

  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-sm font-semibold text-text-primary">{t("title")}</h2>
      {feed.status === "loading" && <p className="text-xs text-text-tertiary">{t("loading")}</p>}
      {feed.status === "error" && (
        <div className="flex flex-col gap-2">
          <p className="text-xs text-text-secondary">{t("error")}</p>
          <ChangelogLink />
        </div>
      )}
      {feed.status === "ready" && feed.entries.length === 0 && (
        <p className="text-xs text-text-tertiary">{t("empty")}</p>
      )}
      {feed.status === "ready" && feed.entries.length > 0 && (
        <>
          <ul className="flex flex-col gap-4">
            {feed.entries.map((entry) => (
              <li key={entry.id} className="flex flex-col gap-1 border-b border-border-default pb-3 last:border-b-0">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs font-medium text-text-primary">{entry.title}</span>
                  <time
                    dateTime={new Date(entry.publishedAt).toISOString()}
                    className="shrink-0 text-[10px] text-text-tertiary"
                  >
                    {format.dateTime(new Date(entry.publishedAt), { dateStyle: "medium" })}
                  </time>
                </div>
                {(entry.repo || entry.version) && (
                  <span className="text-[10px] font-mono text-text-tertiary">
                    {[entry.repo, entry.version].filter(Boolean).join(" ")}
                  </span>
                )}
                {entry.bodyHtml && <EntryBody html={entry.bodyHtml} />}
              </li>
            ))}
          </ul>
          <ChangelogLink />
        </>
      )}
    </div>
  );
}

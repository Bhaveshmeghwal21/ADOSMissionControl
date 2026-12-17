/**
 * @module components/mcp/McpOverview
 * @description The MCP tab overview: what the connector does and the guided
 * local wizard that runs the server on the operator's own machine and reaches
 * drones over their network with each drone's own pairing key.
 * @license GPL-3.0-only
 */

"use client";

import { useTranslations } from "next-intl";
import Link from "next/link";
import { Bot, Eye, Wrench, ShieldCheck, ExternalLink, Rocket, Radar, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useMcpTabStore } from "@/stores/mcp-tab-store";

export function McpOverview() {
  const t = useTranslations("mcp");
  const openWizard = useMcpTabStore((s) => s.openWizard);
  const cards = [
    { icon: Eye, title: t("readTitle"), body: t("readBody") },
    { icon: Wrench, title: t("operateTitle"), body: t("operateBody") },
    { icon: ShieldCheck, title: t("safeTitle"), body: t("safeBody") },
  ];

  return (
    <div className="flex flex-col gap-10">
      <header className="flex flex-col items-center gap-3 text-center">
        <div className="rounded-full bg-bg-secondary p-3">
          <Bot size={28} className="text-accent-primary" />
        </div>
        <h1 className="font-display text-2xl font-semibold text-text-primary">{t("title")}</h1>
        <p className="max-w-xl text-sm leading-relaxed text-text-secondary">{t("subtitle")}</p>
        <span className="rounded-full bg-status-success/15 px-2.5 py-0.5 text-xs font-medium text-status-success">
          {t("local.badge")}
        </span>
        <Button size="lg" icon={<Rocket size={16} />} onClick={openWizard} className="mt-1">
          {t("local.cta")}
        </Button>
        <Link
          href="https://docs.altnautica.com"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 text-sm text-accent-primary hover:underline"
        >
          {t("docsCta")}
          <ExternalLink size={14} />
        </Link>
      </header>

      <div className="grid gap-4 sm:grid-cols-3">
        {cards.map(({ icon: Icon, title, body }) => (
          <div
            key={title}
            className="flex flex-col gap-2 rounded-lg border border-border-default bg-bg-secondary p-4"
          >
            <Icon size={18} className="text-accent-primary" />
            <h2 className="text-sm font-semibold text-text-primary">{title}</h2>
            <p className="text-xs leading-relaxed text-text-secondary">{body}</p>
          </div>
        ))}
      </div>

      {/* Watch it work, live — the MCP activity panel */}
      <section className="flex flex-col gap-3 rounded-lg border border-border-default bg-bg-secondary p-5">
        <div className="flex items-center gap-2">
          <Radar size={18} className="text-accent-primary" />
          <h2 className="text-sm font-semibold text-text-primary">{t("watchTitle")}</h2>
        </div>
        <p className="text-sm leading-relaxed text-text-secondary">{t("watchBody")}</p>
        <ul className="flex flex-col gap-1.5 text-xs text-text-tertiary">
          {[t("watchPointSee"), t("watchPointLocal"), t("watchPointAudit")].map((point) => (
            <li key={point} className="flex items-start gap-2">
              <Check size={13} className="mt-0.5 shrink-0 text-accent-primary" />
              <span>{point}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

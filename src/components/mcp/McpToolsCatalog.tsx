/**
 * @module components/mcp/McpToolsCatalog
 * @description The MCP Tools catalog: the built-in tools an AI client can call
 * through the connector, with search, group-by (namespace / safety class /
 * scope). It renders a committed snapshot exported from the connector
 * (src/data/mcp/tools-catalog.json), not a live fetch.
 * @license GPL-3.0-only
 */

"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Wrench, Search } from "lucide-react";
import catalog from "@/data/mcp/tools-catalog.json";
import { Select } from "@/components/ui/select";
import { safetyClassBadge } from "./mcp-shared";

interface CatalogTool {
  name: string;
  group: string;
  scope: string;
  safetyClass: string;
  description: string;
  affectsFlight?: boolean;
}

type GroupBy = "namespace" | "safety" | "scope";

export function McpToolsCatalog() {
  const t = useTranslations("mcp");
  const tools = catalog.tools as CatalogTool[];
  const [search, setSearch] = useState("");
  const [groupBy, setGroupBy] = useState<GroupBy>("namespace");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return tools;
    return tools.filter(
      (x) => x.name.toLowerCase().includes(q) || x.description.toLowerCase().includes(q),
    );
  }, [tools, search]);

  const groups = useMemo(() => {
    const keyOf = (x: CatalogTool) =>
      groupBy === "namespace" ? x.group : groupBy === "safety" ? x.safetyClass : x.scope;
    const m = new Map<string, CatalogTool[]>();
    for (const x of filtered) {
      const k = keyOf(x);
      const arr = m.get(k);
      if (arr) arr.push(x);
      else m.set(k, [x]);
    }
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [filtered, groupBy]);

  const groupByOptions = [
    { value: "namespace", label: t("tools.byNamespace") },
    { value: "safety", label: t("tools.bySafety") },
    { value: "scope", label: t("tools.byScope") },
  ];

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-1">
        <h2 className="text-base font-semibold text-text-primary">{t("tools.title")}</h2>
        <p className="text-sm text-text-secondary">
          {t("tools.subtitle", { version: catalog.version, count: catalog.toolCount })}
        </p>
        <p className="text-xs text-text-tertiary">{t("tools.scopeNote")}</p>
      </header>

      {/* Controls */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <label className="relative flex flex-1 items-center">
          <Search size={14} className="absolute left-2.5 text-text-tertiary" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("tools.searchPlaceholder")}
            className="w-full rounded-md border border-border-default bg-bg-secondary py-1.5 pl-8 pr-2 text-sm text-text-primary placeholder:text-text-tertiary"
          />
        </label>
        <Select
          label={t("tools.groupBy")}
          options={groupByOptions}
          value={groupBy}
          onChange={(v) => setGroupBy(v as GroupBy)}
          className="sm:w-44"
        />
      </div>

      {groups.length === 0 ? (
        <p className="text-sm text-text-tertiary">{t("tools.noMatch")}</p>
      ) : (
        groups.map(([group, groupTools]) => (
          <section key={group} className="flex flex-col gap-2">
            <h3 className="font-mono text-xs uppercase tracking-wide text-text-tertiary">
              {group} <span className="text-text-tertiary/60">({groupTools.length})</span>
            </h3>
            <div className="flex flex-col gap-1.5">
              {groupTools.map((tool) => {
                return (
                  <div
                    key={tool.name}
                    className="flex flex-col gap-1 rounded-lg border border-border-default bg-bg-secondary p-3"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm text-text-primary">{tool.name}</span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-medium uppercase ${safetyClassBadge(tool.safetyClass)}`}
                      >
                        {tool.safetyClass}
                      </span>
                      {tool.affectsFlight ? (
                        <span className="rounded bg-status-error/15 px-1.5 py-0.5 text-[10px] text-status-error">
                          {t("tools.flight")}
                        </span>
                      ) : null}
                    </div>
                    <p className="text-xs leading-relaxed text-text-secondary">{tool.description}</p>
                  </div>
                );
              })}
            </div>
          </section>
        ))
      )}

      <p className="flex items-center gap-1.5 text-xs text-text-tertiary">
        <Wrench size={12} />
        {t("tools.snapshotNote")}
      </p>
    </div>
  );
}

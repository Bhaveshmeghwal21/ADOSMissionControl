/**
 * @module components/mcp/McpConsoleShell
 * @description The MCP console shell: the grouped sidebar rail over the tab
 * surface, routing the active view (Overview / Connect / Scopes / Catalog /
 * Plugins). The setup wizard stays mounted by the page.
 * @license GPL-3.0-only
 */

"use client";

import { useMcpTabStore } from "@/stores/mcp-tab-store";
import { McpSidebar } from "./McpSidebar";
import { McpOverview } from "./McpOverview";
import { McpConnect } from "./McpConnect";
import { McpScopesReference } from "./McpScopesReference";
import { McpToolsCatalog } from "./McpToolsCatalog";
import { McpPlugins } from "./McpPlugins";
import { McpPluginDetail } from "./McpPluginDetail";

export function McpConsoleShell() {
  const view = useMcpTabStore((s) => s.view);

  return (
    <div className="flex flex-1 flex-col overflow-hidden md:flex-row">
      <McpSidebar />

      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-3xl px-6 py-8">
          {view.kind === "overview" && <McpOverview />}
          {view.kind === "connect" && <McpConnect />}
          {view.kind === "scopes" && <McpScopesReference />}
          {view.kind === "catalog" && <McpToolsCatalog />}
          {view.kind === "plugins" && <McpPlugins />}
          {view.kind === "plugin" && <McpPluginDetail pluginId={view.pluginId} />}
        </div>
      </div>
    </div>
  );
}

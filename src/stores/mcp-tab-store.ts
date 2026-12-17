/**
 * @module mcp-tab-store
 * @description In-page UI state for the `/mcp` tab: the active view in the
 * grouped sidebar, rail state (expanded plugin nodes, the plugin filter) and
 * the setup wizard. The store resets to Overview each visit.
 * @license GPL-3.0-only
 */

import { create } from "zustand";

/**
 * How the operator runs the MCP server: `docker` pulls the ready-built image
 * (needs only Docker), `source` clones and builds the repo (needs Node.js, git,
 * pnpm).
 */
export type McpRuntime = "docker" | "source";

/**
 * The active view in the MCP tab's grouped sidebar. A discriminated union so a
 * view can carry its own arguments (a per-plugin page carries its `pluginId`).
 */
export type McpView =
  | { kind: "overview" }
  | { kind: "connect" }
  | { kind: "scopes" }
  | { kind: "catalog" }
  | { kind: "plugins" }
  | { kind: "plugin"; pluginId: string };

interface McpTabState {
  /** The active sidebar view. */
  view: McpView;
  /** Expanded plugin nodes in the rail (their tool leaves are shown). */
  expandedPlugins: string[];
  /** The plugins-segment filter box text. */
  pluginFilter: string;
  /** The guided setup wizard (prerequisites → get → pick → add → verify). */
  wizardOpen: boolean;
  /** How the setup recipes run the server. Session-sticky: not in MCP_TAB_RESET. */
  runtime: McpRuntime;
  navigate: (view: McpView) => void;
  openWizard: () => void;
  closeWizard: () => void;
  togglePlugin: (pluginId: string) => void;
  setPluginFilter: (q: string) => void;
  setRuntime: (runtime: McpRuntime) => void;
}

export const useMcpTabStore = create<McpTabState>((set) => ({
  view: { kind: "overview" },
  expandedPlugins: [],
  pluginFilter: "",
  wizardOpen: false,
  runtime: "docker",
  navigate: (view) => set({ view }),
  openWizard: () => set({ wizardOpen: true }),
  closeWizard: () => set({ wizardOpen: false }),
  togglePlugin: (pluginId) =>
    set((s) => ({
      expandedPlugins: s.expandedPlugins.includes(pluginId)
        ? s.expandedPlugins.filter((x) => x !== pluginId)
        : [...s.expandedPlugins, pluginId],
    })),
  setPluginFilter: (pluginFilter) => set({ pluginFilter }),
  setRuntime: (runtime) => set({ runtime }),
}));

/** The reset applied when the operator leaves the tab. */
export const MCP_TAB_RESET: Pick<
  McpTabState,
  "view" | "expandedPlugins" | "pluginFilter" | "wizardOpen"
> = {
  view: { kind: "overview" },
  expandedPlugins: [],
  pluginFilter: "",
  wizardOpen: false,
};

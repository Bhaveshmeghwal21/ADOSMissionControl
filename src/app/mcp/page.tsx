/**
 * @module app/mcp
 * @description The ADOS MCP tab: the console (overview, connect, scopes, tool
 * catalog, plugin tools) and the guided local setup wizard, which points an MCP
 * server on the operator's own machine at their drones.
 * @license GPL-3.0-only
 */

"use client";

import { useEffect } from "react";
import { useMcpTabStore, MCP_TAB_RESET } from "@/stores/mcp-tab-store";
import { McpConsoleShell } from "@/components/mcp/McpConsoleShell";
import { McpSetupWizard } from "@/components/mcp/McpSetupWizard";

export default function McpPage() {
  // Reset the tab's transient UI state when the operator navigates away, so a
  // return starts fresh on Overview with no dialog left open.
  useEffect(() => () => useMcpTabStore.setState(MCP_TAB_RESET), []);

  return (
    <>
      <McpConsoleShell />
      <McpSetupWizard />
    </>
  );
}

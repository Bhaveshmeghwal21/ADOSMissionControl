/**
 * @module AgentPeripheralsStore
 * @description Zustand store for ADOS Drone Agent peripheral device management.
 * @license GPL-3.0-only
 */

import { create } from "zustand";
import type { PeripheralInfo } from "@/lib/agent/types";
import { agentConnectionLink } from "./agent-connection/link";

interface AgentPeripheralsState {
  peripherals: PeripheralInfo[];
}

/** How a hardware scan ended: the list was read (`done`, possibly empty), or
 * the read failed or no client was attached (`failed`). */
export type PeripheralScanOutcome = "done" | "failed";

interface AgentPeripheralsActions {
  fetchPeripherals: () => Promise<void>;
  scanPeripherals: () => Promise<PeripheralScanOutcome>;
  clear: () => void;
}

export type AgentPeripheralsStore = AgentPeripheralsState & AgentPeripheralsActions;

export const useAgentPeripheralsStore = create<AgentPeripheralsStore>((set) => ({
  peripherals: [],

  async fetchPeripherals() {
    const link = agentConnectionLink();
    if (!link) return;
    const { client } = link;
    if (!client) return;
    try {
      const peripherals = await client.getPeripherals();
      set({ peripherals });
    } catch { /* silent */ }
  },

  async scanPeripherals() {
    const link = agentConnectionLink();
    if (!link) return "failed";
    const { client } = link;
    if (!client) return "failed";
    try {
      const peripherals = await client.scanPeripherals();
      set({ peripherals });
      return "done";
    } catch {
      return "failed";
    }
  },

  clear() {
    set({ peripherals: [] });
  },
}));

/**
 * @module DemoFleetStore
 * @description The simulated fleet roster demo mode shows. Written only by
 * the demo provider (from the mock layer); empty in every real session, so a
 * real fleet is the browser-local paired nodes alone.
 * @license GPL-3.0-only
 */

import { create } from "zustand";
import type { NodeProfile } from "@/lib/nodes/node-profile";

/** One simulated node in the demo roster. */
export interface DemoFleetAgent {
  deviceId: string;
  name: string;
  agentVersion?: string;
  board?: string;
  tier?: number;
  os?: string;
  mdnsHost?: string;
  lastIp?: string;
  lastSeen?: number;
  fcConnected?: boolean;
  pairedAt: number;
  profile?: NodeProfile;
  /** Ground-station role when applicable; null on drones. */
  role?: "direct" | "relay" | "receiver" | null;
}

interface DemoFleetState {
  agents: DemoFleetAgent[];
  setAgents: (agents: DemoFleetAgent[]) => void;
  clear: () => void;
}

export const useDemoFleetStore = create<DemoFleetState>((set) => ({
  agents: [],
  setAgents: (agents) => set({ agents }),
  clear: () => set({ agents: [] }),
}));

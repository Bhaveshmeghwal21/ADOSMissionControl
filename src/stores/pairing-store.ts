/**
 * @module PairingStore
 * @description Zustand store for ADOS agent pairing and discovery state.
 * Holds discovered agents (mDNS/local), the selected node and pairing flow
 * state. Paired nodes live in `local-nodes-store`.
 * @license GPL-3.0-only
 */

import { create } from "zustand";

export interface DiscoveredAgent {
  deviceId: string;
  name: string;
  board: string;
  version: string;
  mdnsHost: string;
  localIp?: string;
}

interface PairingState {
  discoveredAgents: DiscoveredAgent[];
  selectedPairedId: string | null;
  pairingInProgress: boolean;
  pairingError: string | null;

  setDiscoveredAgents: (agents: DiscoveredAgent[]) => void;
  selectPairedDrone: (droneId: string | null) => void;
  setPairingInProgress: (inProgress: boolean) => void;
  setPairingError: (error: string | null) => void;
  clear: () => void;
}

export const usePairingStore = create<PairingState>((set) => ({
  discoveredAgents: [],
  selectedPairedId: null,
  pairingInProgress: false,
  pairingError: null,

  setDiscoveredAgents: (agents) => set({ discoveredAgents: agents }),
  selectPairedDrone: (droneId) => set({ selectedPairedId: droneId }),
  setPairingInProgress: (inProgress) => set({ pairingInProgress: inProgress }),
  setPairingError: (error) => set({ pairingError: error }),
  clear: () =>
    set({
      discoveredAgents: [],
      selectedPairedId: null,
      pairingInProgress: false,
      pairingError: null,
    }),
}));

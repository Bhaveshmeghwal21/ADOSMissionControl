/**
 * @module AgentCapabilities
 * @description Zustand store for ADOS agent capabilities: compute, vision,
 * features, models, plus radio + heartbeat health surfaces.
 *
 * Package entry. The state shape lives in `types.ts`, the normalizer +
 * per-field derivers in `normalizer.ts`, and the Zustand create() call in
 * `state.ts`.
 *
 * @license GPL-3.0-only
 */

export {
  useAgentCapabilitiesStore,
  selectDeviceCapabilities,
  capabilityPresence,
} from "./state";
export type {
  AgentCapabilitiesActions,
  AgentCapabilitiesState,
  AgentCapabilitiesStore,
  AgentCapabilitySnapshot,
  AgentRole,
  CapabilityPresence,
  ManualConnectionUrls,
  RuntimeMode,
  WfbFailoverState,
} from "./types";

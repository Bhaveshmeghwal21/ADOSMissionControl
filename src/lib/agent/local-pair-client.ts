/**
 * @module LocalPairClient
 * @description REST helpers for the local-first pair flow used by
 * the Add-a-Node card. Hits the agent's existing
 * ``/api/pairing/info`` and ``/api/pairing/claim`` endpoints
 * directly over LAN.
 *
 * The agent treats the act of being on the same LAN as the auth
 * boundary for these two routes — claim only works while the agent
 * is unpaired, and the returned API key is what the GCS uses for
 * every subsequent call.
 *
 * This file is a thin barrel: the credential-exchange helpers live in
 * `./local-pair/*` (types, errors, transport, probe, claim, unpair).
 * Callers keep importing every name from this path unchanged.
 *
 * @license GPL-3.0-only
 */

export type {
  AgentBindState,
  AgentRadioSnapshot,
  ProbeResult,
  ClaimResult,
} from "./local-pair/types";

export type { DashboardPinStatus } from "./local-pair/dashboard-pin";

export { AgentAlreadyPairedError, PairClientError } from "./local-pair/errors";
export { normaliseHost } from "./local-pair/transport";
export { probeAgent } from "./local-pair/probe";
export { pairLocally } from "./local-pair/claim";
export { unpairLocal } from "./local-pair/unpair";
export {
  getDashboardPinStatus,
  setDashboardPin,
  clearDashboardPin,
  dashboardPinLockCopy,
} from "./local-pair/dashboard-pin";
export {
  dashboardSessionFor,
  forgetDashboardSession,
  verifyDashboardPin,
} from "./local-pair/dashboard-session";

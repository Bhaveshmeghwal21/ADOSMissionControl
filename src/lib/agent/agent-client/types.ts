/**
 * @module agent/agent-client/types
 * @description GCS-side narrowings for the blocks the generated agent
 * contract (`agent-api.generated.ts`) still leaves open (`unknown` or a bare
 * record). Each type starts from the generated wire type and names only the
 * open fields; every closed field comes from the contract.
 * @license GPL-3.0-only
 */

import type { VideoConfigView, VideoLatency } from "../agent-api.generated";

/** One rung of the adaptive bitrate / FEC ladder. */
export interface AdaptiveTier {
  idx: number;
  name: string;
  bitrate_kbps: number;
  fec_k: number;
  fec_n: number;
}

/** The closed-loop video controller's state. */
export interface VideoConfigAdaptive {
  available: boolean;
  enabled?: boolean;
  auto?: boolean;
  tier_idx?: number;
  tier_name?: string;
  bitrate_kbps?: number;
  fec_k?: number;
  fec_n?: number;
  bad_streak?: number;
  clean_streak?: number;
  last_action_reason?: string;
  tiers?: AdaptiveTier[];
}

/** Link-liveness fields the agent reports alongside the config, read from the
 * radio's stats sidecar. Each is optional: the agent omits a counter it has no
 * current reading for. */
export interface VideoConfigLink {
  /** Per-stream transmit/receive throughput counters. Flat counters while
   * the link reports connected indicate a silently dead radio pipe. */
  tx_bytes_per_s?: number | null;
  valid_rx_packets_per_s?: number | null;
  video_inbound_bytes_per_s?: number | null;
  rx_silent_seconds?: number | null;
  /** Single-node acquisition signal. Each agent reports only its own radio
   * state: the channel it sits on, whether it has locked onto the peer, and
   * where it is in the acquisition flow. There is no peer channel on this
   * payload, so lock is the only cross-link truth. */
  channel?: number | null;
  channel_locked?: boolean | null;
  acquire_state?: string | null;
}

/** One channel hop the hop supervisor took. */
export interface HopEntry {
  /** Unix seconds. */
  at: number;
  /** Channel before. */
  from: number;
  /** Channel after. */
  to: number;
  trigger: "periodic" | "reactive" | string;
  ok: boolean;
}

/** `GET /api/video/config` hopping block. */
export interface HoppingState {
  enabled: boolean;
  band: string | null;
  hop_period_seconds: number | null;
  history: HopEntry[];
  last_hop_at?: number;
  /** Ground station only: which key the control plane authenticates under.
   * Read through `normalizeHopKeyStatus`; absent on the drone side. */
  key_status?: string | null;
}

/** `GET /api/video/config` (and the `POST` answer) with its open `adaptive`,
 * `link` and `hopping` blocks named. `radio` and `encoder` are absent when
 * the agent could not load its config file; `configError` then names the
 * fault instead of reporting defaults. */
export type VideoConfig = Omit<VideoConfigView, "adaptive" | "link" | "hopping"> & {
  adaptive: VideoConfigAdaptive;
  link: VideoConfigLink | null;
  hopping: HoppingState | null;
};

/** `GET /api/video/latency`, the drone-side SEI probe's publish latency, with
 * its open reading fields named. */
export type VideoLatencyReading = Omit<
  VideoLatency,
  "latency_ms" | "ewma_ms" | "samples" | "source"
> & {
  latency_ms: number | null;
  ewma_ms?: number | null;
  samples?: number | null;
  source?: string | null;
};

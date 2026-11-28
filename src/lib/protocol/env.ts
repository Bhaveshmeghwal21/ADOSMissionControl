/**
 * What a protocol adapter needs from the application around it: the
 * operator's protocol settings, a diagnostics sink and a place to report
 * per-link signing counters. The adapter receives it through its constructor,
 * so nothing under `lib/protocol` reaches into an application store.
 * `src/lib/fc/protocol-env.ts` builds the store-backed one.
 *
 * @module protocol/env
 * @license GPL-3.0-only
 */

/** The operator settings the protocol layer reads. */
export interface ProtocolSettings {
  /** The GCS requests telemetry stream rates; false leaves them to the vehicle or the agent's router. */
  readonly gcsManagesTelemetryRates: boolean;
  /** Drop inbound frames whose MAVLink signature does not verify. */
  readonly enforceInboundSigning: boolean;
}

/** Link events the protocol layer reports. */
export type ProtocolEventType = "link_restored";

/** Where the protocol layer records frame and link diagnostics. */
export interface DiagnosticsSink {
  /** True while a diagnostics surface is mounted; per-frame logging runs only then. */
  isActive(): boolean;
  recordParseEvent(): void;
  logMessage(msgId: number, msgName: string, direction: "in" | "out", size: number, rawHex?: string): void;
  recordCallbackLatency(latencyMs: number): void;
  recordFrameProcessingTime(timeMs: number): void;
  logEvent(type: ProtocolEventType, description: string): void;
}

/**
 * Inbound signature tallies for one link. `signedOk`/`signedBad` count only
 * while a signing key is loaded (no key, nothing to verify with); `unsigned`
 * counts every frame that arrived without a signature.
 */
export interface LinkSigningCounters {
  signedOk: number;
  signedBad: number;
  unsigned: number;
}

/** Where per-link signing counters go. */
export interface SigningBinding {
  setLinkCounters(linkId: string, counters: LinkSigningCounters): void;
  clearLink(linkId: string): void;
}

export interface ProtocolEnv {
  /** The current settings, read when they are needed. */
  settings: () => ProtocolSettings;
  /** Call `cb` whenever the settings change; returns the unsubscribe. */
  onSettingsChange: (cb: () => void) => () => void;
  diagnostics: DiagnosticsSink;
  signing: SigningBinding;
}

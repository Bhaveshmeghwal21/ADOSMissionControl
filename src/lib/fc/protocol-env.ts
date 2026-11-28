/**
 * The store-backed `ProtocolEnv`: protocol settings from the settings store,
 * frame diagnostics into the diagnostics store, signing counters into the
 * signing store. Every adapter the application builds receives this one.
 *
 * @module fc/protocol-env
 * @license GPL-3.0-only
 */

import type { ProtocolEnv } from "@/lib/protocol/env";
import { useSettingsStore } from "@/stores/settings-store";
import { useDiagnosticsStore } from "@/stores/diagnostics-store";
import { useSigningStore } from "@/stores/signing-store";

export const protocolEnv: ProtocolEnv = {
  settings: () => {
    const s = useSettingsStore.getState();
    return {
      gcsManagesTelemetryRates: s.gcsManagesTelemetryRates,
      enforceInboundSigning: s.enforceInboundSigning,
    };
  },
  onSettingsChange: (cb) => useSettingsStore.subscribe(() => cb()),
  diagnostics: {
    isActive: () => useDiagnosticsStore.getState().diagnosticsSubscribed > 0,
    recordParseEvent: () => useDiagnosticsStore.getState().recordParseEvent(),
    logMessage: (msgId, msgName, direction, size, rawHex) =>
      useDiagnosticsStore.getState().logMessage(msgId, msgName, direction, size, rawHex),
    recordCallbackLatency: (ms) => useDiagnosticsStore.getState().recordCallbackLatency(ms),
    recordFrameProcessingTime: (ms) => useDiagnosticsStore.getState().recordFrameProcessingTime(ms),
    logEvent: (type, description) => useDiagnosticsStore.getState().logEvent(type, description),
  },
  signing: {
    setLinkCounters: (linkId, counters) => useSigningStore.getState().setLinkCounters(linkId, counters),
    clearLink: (linkId) => useSigningStore.getState().clearLink(linkId),
  },
};

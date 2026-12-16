"use client";

/**
 * @module hardware/radio/use-radio-readings
 * @description Resolves every radio reading the panel shows from the LAN poll and this node's fleet status row.
 * @license GPL-3.0-only
 */

import { useMemo, useRef } from "react";
import { useGroundStationStore } from "@/stores/ground-station-store";
import { useClockStore } from "@/stores/clock-store";
import { useClockTick } from "@/lib/agent/freshness";
import { useCommandFleetStore } from "@/stores/command-fleet-store";
import { useLocalNodesStore } from "@/stores/local-nodes-store";
import type {
  RadioState,
  RadioLinkState,
  RadioTopology,
  RadioPeerLink,
  RadioHopState,
  RadioAcquireState,
} from "@/lib/api/ground-station/types";
import { BROWNOUT_TX_FLOOR_DBM, DEFAULT_TX_MAX_DBM } from "./constants";
import {
  pickRadioFromStatus,
  pickReceiverFromStatus,
  resolveRadioSource,
  type StatusRadioRow,
} from "./status-radio";

export function useRadioReadings(
  hasAgent: boolean,
  nodeDeviceId: string | null,
  wfbTxPowerDbm: number | null,
) {
  const linkHealth = useGroundStationStore((s) => s.linkHealth);
  const lanFetchedAt = useGroundStationStore((s) => s.lastFetchedAt);
  // Staleness has to move on its own: a poll that stops landing must age the
  // card out without waiting for an unrelated re-render.
  useClockTick();
  const now = useClockStore((s) => s.now);

  const nodeStatuses = useCommandFleetStore((s) => s.nodeStatuses);
  const localNodes = useLocalNodesStore((s) => s.nodes);
  // Every fleet status row that carries a radio block, named by its node's
  // pairing record. Only rows for an agent this panel has will be picked.
  const rows = useMemo<StatusRadioRow[]>(() => {
    if (!hasAgent) return [];
    return Object.values(nodeStatuses).map((st) => {
      const node = localNodes.find((n) => n.deviceId === st.deviceId);
      return {
        status: {
          deviceId: st.deviceId,
          radio: (st.radio ?? undefined) as RadioState | undefined,
          updatedAt: st.updatedAt,
        },
        drone: { deviceId: st.deviceId, name: node?.name, mdnsHost: node?.mdnsHost },
      };
    });
  }, [hasAgent, nodeStatuses, localNodes]);
  // Key the radio block to THIS node — the freshest row anywhere could belong
  // to another node and render its link on this panel (no fabricated reading).
  const { radio: statusRadioRow, hostname, updatedAt: statusUpdatedAt } = useMemo(
    () => pickRadioFromStatus(rows, nodeDeviceId),
    [rows, nodeDeviceId],
  );

  // Calibration measurement source: the fleet node that is RECEIVING a peer's
  // downlink (reports a valid decode rate). The sweep runs on the connected
  // (transmit) agent; the score reads this receiver's decode-side stats. A ref
  // tracks the latest snapshot so the calibration loop reads fresh values
  // between heartbeats without re-rendering the wizard.
  const receiver = useMemo(() => pickReceiverFromStatus(rows), [rows]);
  const receiverName = receiver.hostname;
  const receiverRef = useRef(receiver);
  receiverRef.current = receiver;

  // Which source may speak: the LAN poll is this node's own agent answering at
  // 2 Hz, and the fleet status row keeps its last value until the next poll.
  // A stale row is not a reading, and it overrides a shared value only when
  // its own timestamp proves it is newer.
  const source = resolveRadioSource({ statusUpdatedAt, lanFetchedAt, now });
  const statusRadio = source.statusFresh ? statusRadioRow : null;
  const lan = source.lanFresh ? linkHealth : null;
  /** LAN-first pick for a reading both sources carry. */
  const shared = <T,>(
    lanValue: T | null | undefined,
    statusValue: T | null | undefined,
  ): T | null =>
    source.statusWinsShared
      ? (statusValue ?? lanValue ?? null)
      : (lanValue ?? statusValue ?? null);

  const linkState: RadioLinkState =
    source.statusWinsShared && statusRadio?.state
      ? (statusRadio.state as RadioLinkState)
      : lan?.rssi_dbm != null
        ? "connected"
        : statusRadio?.state
          ? (statusRadio.state as RadioLinkState)
          : "disconnected";
  // Unknown until a fresh radio row reports it: no chip and no brownout
  // warning are raised on a guessed bus-powered topology.
  const topology: RadioTopology | null = statusRadio?.topology
    ? (statusRadio.topology as RadioTopology)
    : null;
  const rssiDbm = shared(lan?.rssi_dbm, statusRadio?.rssiDbm);
  const bitrateMbps = shared(
    lan?.bitrate_mbps,
    statusRadio?.bitrateKbps != null ? statusRadio.bitrateKbps / 1000 : null,
  );
  const channel = shared(lan?.channel, statusRadio?.channel);
  const freqMhz = statusRadio?.freqMhz ?? null;
  const bandwidthMhz = statusRadio?.bandwidthMhz ?? null;
  const fecRecovered = shared(lan?.fec_rec, statusRadio?.fecRecovered);
  const fecLost = shared(lan?.fec_lost, statusRadio?.fecLost);
  const driver = statusRadio?.driver ?? null;
  const iface = statusRadio?.iface ?? null;
  const snrDb = statusRadio?.snrDb ?? null;
  const noiseDbm = statusRadio?.noiseDbm ?? null;
  const lossPercent = statusRadio?.lossPercent ?? null;
  const mcsIndex = statusRadio?.mcsIndex ?? null;
  const rxSilentSeconds = statusRadio?.rxSilentSeconds ?? null;
  const txVideoStalled = statusRadio?.txVideoStalled ?? null;
  const txVideoStallKills = statusRadio?.txVideoStallKills ?? null;
  // Selected WFB adapter surface. adapterInjectionOk === false means the
  // agent found no injection-capable adapter and refuses to transmit.
  const adapterChipset = statusRadio?.adapterChipset ?? null;
  const adapterInjectionOk = statusRadio?.adapterInjectionOk ?? null;
  const adapterUsbDegraded = statusRadio?.adapterUsbDegraded ?? null;
  const adapterUsbSpeedMbps = statusRadio?.adapterUsbSpeedMbps ?? null;
  const txPowerDbm = statusRadio?.txPowerDbm ?? wfbTxPowerDbm;
  const txPowerMaxDbm = statusRadio?.txPowerMaxDbm ?? DEFAULT_TX_MAX_DBM;

  // Live radio tuning surface (the running trio + adaptive state). Read-only
  // display values; the WfbTuningCard drives changes via onApply*.
  const fecK = statusRadio?.fecK ?? null;
  const fecN = statusRadio?.fecN ?? null;
  const adaptiveBitrateEnabled = statusRadio?.adaptiveBitrateEnabled ?? null;
  const recommendedTierName = statusRadio?.recommendedTierName ?? null;

  // Ground receive acquisition surface. acquireState / channelLocked
  // describe the channel-acquirer; reacquireKills counts destructive
  // ground wfb_rx restarts (a climbing value = thrashing receive link);
  // validRxPacketsPerS is the per-second valid WFB decode rate.
  const acquireState: RadioAcquireState | null =
    statusRadio?.acquireState ?? null;
  const channelLocked = statusRadio?.channelLocked ?? null;
  const reacquireKills = statusRadio?.reacquireKills ?? null;
  const rxZombieKills = statusRadio?.rxZombieKills ?? null;
  const validRxPacketsPerS = statusRadio?.validRxPacketsPerS ?? null;

  // WFB link-diagnosis verdict + received-frame counters. Null when the
  // agent doesn't report them so the card skips the chip
  // and the counter rows rather than fabricating a reading.
  const linkDiag = statusRadio?.linkDiag ?? null;
  const packetsAll = statusRadio?.packetsAll ?? null;
  const decryptErrors = statusRadio?.decryptErrors ?? null;

  // Channel rendezvous + hop surface. Read-only: the agent owns
  // channel / band / reg-domain config and the hop supervisor decides
  // when to move. The card stays hidden when the agent reports none of
  // these.
  const homeChannel = statusRadio?.homeChannel ?? null;
  const band = statusRadio?.band ?? null;
  const regDomain = statusRadio?.regDomain ?? null;
  const monitorActive = statusRadio?.monitorActive ?? null;
  const txActive = statusRadio?.txActive ?? null;
  const peerLink: RadioPeerLink | null = statusRadio?.peerLink ?? null;
  const hopState: RadioHopState | null = statusRadio?.hopState ?? null;
  const paired = statusRadio?.paired ?? false;

  // "Paired — no video": the control link is up (paired and a peer has
  // been heard) but no valid WFB packets are decoding on the ground.
  // This is the operator's cue that the radio handshake succeeded yet
  // the video downlink isn't flowing. A non-zero decode rate means the
  // receive link is genuinely live.
  const pairedNoVideo =
    paired &&
    (peerLink === "linked" || acquireState === "locked") &&
    validRxPacketsPerS != null &&
    validRxPacketsPerS <= 0;

  // Brownout: VBUS topology + above 12 dBm. Agent firmware caps the
  // slider in hardware; this is just an informational pill.
  const showBrownoutWarning =
    topology === "host_vbus" &&
    txPowerDbm != null &&
    txPowerDbm > BROWNOUT_TX_FLOOR_DBM;

  return {
    hostname,
    receiverName,
    receiverRef,
    linkState,
    topology,
    rssiDbm,
    bitrateMbps,
    channel,
    freqMhz,
    bandwidthMhz,
    fecRecovered,
    fecLost,
    driver,
    iface,
    snrDb,
    noiseDbm,
    lossPercent,
    mcsIndex,
    rxSilentSeconds,
    txVideoStalled,
    txVideoStallKills,
    adapterChipset,
    adapterInjectionOk,
    adapterUsbDegraded,
    adapterUsbSpeedMbps,
    txPowerDbm,
    txPowerMaxDbm,
    fecK,
    fecN,
    adaptiveBitrateEnabled,
    recommendedTierName,
    acquireState,
    channelLocked,
    reacquireKills,
    rxZombieKills,
    validRxPacketsPerS,
    linkDiag,
    packetsAll,
    decryptErrors,
    homeChannel,
    band,
    regDomain,
    monitorActive,
    txActive,
    peerLink,
    hopState,
    paired,
    pairedNoVideo,
    showBrownoutWarning,
  };
}

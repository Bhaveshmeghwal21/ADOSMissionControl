"use client";

/**
 * @module components/fc/security/signing/use-signing-actions
 * @description Extracted state and action handlers for the signing panel.
 *
 * Owns the lifecycle of enrollment, rotation and disable, plus the two settle
 * steps for an unconfirmed state. ArduPilot never acknowledges SETUP_SIGNING,
 * so a key that may be on the FC is never discarded: an interrupted enrollment keeps both keys until the operator says
 * which one the FC holds, and a disable the agent could not verify keeps the
 * key until the operator confirms unsigned commands are accepted. Also runs
 * the on-mount effect that pulls capability and key presence.
 */

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";

import { useAgentConnectionStore } from "@/stores/agent-connection";
import { useDroneManager } from "@/stores/drone-manager";
import { useSigningStore } from "@/stores/signing-store";
import {
  clear as clearKeystoreRecord,
  getRecord,
  settleUnconfirmedKey,
  updateEnrollmentState,
} from "@/lib/protocol/signing-keystore";
import { AgentHttpError } from "@/lib/agent/agent-client/transport";
import { allocateLocalLinkId } from "@/lib/protocol/link-id-allocator";
import { enrollNewKey } from "./enroll-key";

export interface SigningActions {
  // Local UI state
  busy: boolean;
  error: string | null;
  enrollStartedAt: number | null;
  enrollFailed: boolean;
  exportOpen: boolean;
  importOpen: boolean;
  /** Enroll with the key also stored on the node, so the agent signs its own traffic. */
  agentHoldsKey: boolean;
  setAgentHoldsKey: (holds: boolean) => void;
  /** What the last enrollment's answer said about the node keeping the key;
   * null before an enrollment in this session. */
  nodeHoldsKey: boolean | null;
  // UI setters
  setExportOpen: (open: boolean) => void;
  setImportOpen: (open: boolean) => void;
  setEnrollStartedAt: (at: number | null) => void;
  setEnrollFailed: (failed: boolean) => void;
  setBusy: (busy: boolean) => void;
  // Action handlers
  handleEnable: () => Promise<void>;
  handleDisable: () => Promise<void>;
  handleRotate: () => Promise<void>;
  /** Settle an unconfirmed enrollment: the FC took the new key, or kept the old one. */
  handleSettleNewKey: (fcHolds: "new" | "previous") => Promise<void>;
  /** Settle an unconfirmed disable: signing is off on the FC, or it is still on. */
  handleSettleDisable: (signingOff: boolean) => Promise<void>;
}

export function useSigningActions(droneId: string): SigningActions {
  const client = useAgentConnectionStore((s) => s.client);
  const t = useTranslations("fcSigning");

  const setCapability = useSigningStore((s) => s.setCapability);
  const setBrowserKey = useSigningStore((s) => s.setBrowserKey);
  const setEnrollmentState = useSigningStore((s) => s.setEnrollmentState);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enrollStartedAt, setEnrollStartedAt] = useState<number | null>(null);
  const [enrollFailed, setEnrollFailed] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [agentHoldsKey, setAgentHoldsKey] = useState(false);
  const [nodeHoldsKey, setNodeHoldsKey] = useState<boolean | null>(null);

  // On drone change, refresh capability + local key presence.
  useEffect(() => {
    if (!droneId || !client) return;
    let cancelled = false;
    (async () => {
      try {
        const cap = await client.getSigningCapability();
        if (!cancelled) setCapability(droneId, cap);
      } catch {
        // keep whatever we had
      }
      const rec = await getRecord(droneId);
      if (cancelled) return;
      setBrowserKey(
        droneId,
        rec
          ? {
              keyId: rec.keyId,
              enrolledAt: rec.enrolledAt,
              enrollmentState: rec.enrollmentState,
              previousKeyId: rec.previous?.keyId ?? null,
            }
          : null,
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [client, droneId, setCapability, setBrowserKey]);

  const handleEnable = useCallback(async () => {
    if (!client || !droneId) return;
    setBusy(true);
    setError(null);
    setEnrollFailed(false);

    // Enrollment needs an online FC: SETUP_SIGNING is the only way the key
    // reaches it, and nothing is kept for a later attempt.
    let capability;
    try {
      capability = await client.getSigningCapability();
    } catch {
      capability = null;
    }
    if (capability && capability.reason === "fc_not_connected") {
      setError(
        "Flight controller is not connected. Enrollment needs an online drone. Try again once the drone reconnects.",
      );
      setBusy(false);
      return;
    }

    setEnrollStartedAt(Date.now());
    const linkId = allocateLocalLinkId();
    try {
      // The outcome is honoured whenever it arrives: a late answer still
      // decides what this browser keeps.
      const outcome = await enrollNewKey({ client, droneId, linkId, agentHoldsKey });
      if (outcome.kind !== "failed") setNodeHoldsKey(outcome.nodeHoldsKey);
      const nodeRefusedKey = agentHoldsKey && outcome.kind !== "failed" && !outcome.nodeHoldsKey;
      const nodeKeyWarning =
        "The node did not keep the key, so the agent cannot sign its own traffic. Over a serial link the flight controller drops the agent's own frames while signing is on.";

      if (outcome.kind === "failed") {
        setError(outcome.error);
        setEnrollFailed(true);
        return;
      }

      if (outcome.kind === "unconfirmed") {
        setBrowserKey(droneId, {
          keyId: outcome.keyId,
          enrolledAt: outcome.enrolledAt,
          enrollmentState: "unconfirmed",
          previousKeyId: outcome.previousKeyId,
        });
        setError(outcome.reason ?? (nodeRefusedKey ? `${t("enrollSentNotConfirmed")} ${nodeKeyWarning}` : t("enrollSentNotConfirmed")));
        return;
      }

      setBrowserKey(droneId, {
        keyId: outcome.keyId,
        enrolledAt: outcome.enrolledAt,
        enrollmentState: "enrolled",
      });
      setEnrollStartedAt(null);
      if (nodeRefusedKey) setError(nodeKeyWarning);
    } finally {
      setBusy(false);
    }
  }, [client, droneId, setBrowserKey, t, agentHoldsKey]);

  const handleDisable = useCallback(async () => {
    if (!client || !droneId) return;
    if (!confirm("Disable MAVLink signing for this drone?\n\nThis sends the flight controller an empty key. Unless the agent sees the flight controller stop signing, this browser keeps its key until you confirm unsigned commands are accepted.")) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await client.disableSigningOnFc();
      if (result.verified) {
        // The FC was seen sending unsigned frames after the empty key: signing
        // is off, so this browser's key has nothing left to sign for.
        await clearKeystoreRecord(droneId);
        setBrowserKey(droneId, null);
        setBusy(false);
        return;
      }
      setError(t("disableSentNotConfirmed"));
    } catch (e) {
      if (e instanceof AgentHttpError) {
        // The agent answered and sent nothing: signing is unchanged.
        setError(e.message);
        setBusy(false);
        return;
      }
      // The request may have reached the FC before it failed.
      setError(`The disable request did not complete (${e instanceof Error ? e.message : String(e)}); it may have reached the flight controller.`);
    }
    await updateEnrollmentState(droneId, "disable_unconfirmed");
    setEnrollmentState(droneId, "disable_unconfirmed");
    setBusy(false);
  }, [client, droneId, setEnrollmentState, setBrowserKey, t]);

  const handleSettleDisable = useCallback(async (signingOff: boolean) => {
    if (!droneId) return;
    setError(null);
    if (!signingOff) {
      await updateEnrollmentState(droneId, "enrolled");
      setEnrollmentState(droneId, "enrolled");
      return;
    }
    await clearKeystoreRecord(droneId);
    setBrowserKey(droneId, null);
  }, [droneId, setEnrollmentState, setBrowserKey]);

  const handleSettleNewKey = useCallback(async (fcHolds: "new" | "previous") => {
    if (!droneId) return;
    setError(null);
    const settled = await settleUnconfirmedKey(droneId, fcHolds === "new" ? "current" : "previous");
    if (!settled) {
      setError("There is no retained key to restore for this drone.");
      return;
    }
    setBrowserKey(droneId, { keyId: settled.keyId, enrolledAt: settled.enrolledAt, enrollmentState: "enrolled" });
  }, [droneId, setBrowserKey]);

  const handleRotate = useCallback(async () => {
    if (!client || !droneId) return;
    if (!confirm("Rotate the signing key?\n\nA new 32-byte key will be generated and enrolled with the flight controller. The old key is replaced once the agent reports the new one sent.")) {
      return;
    }
    await handleEnable();
  }, [client, droneId, handleEnable]);

  return {
    busy,
    error,
    enrollStartedAt,
    enrollFailed,
    exportOpen,
    importOpen,
    agentHoldsKey,
    setAgentHoldsKey,
    nodeHoldsKey,
    setExportOpen,
    setImportOpen,
    setEnrollStartedAt,
    setEnrollFailed,
    setBusy,
    handleEnable,
    handleDisable,
    handleRotate,
    handleSettleNewKey,
    handleSettleDisable,
  };
}

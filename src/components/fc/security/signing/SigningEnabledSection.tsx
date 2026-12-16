"use client";

/**
 * @module components/fc/security/signing/SigningEnabledSection
 * @description Rendered when this browser holds a signing key. Shows status,
 * key fingerprint, action buttons, and the debug sub-section. When the FC's state is unknown (an interrupted enrollment or an
 * unacknowledged disable) it asks the operator to settle it instead of
 * claiming either outcome.
 */

import { useTranslations } from "next-intl";
import { Lock, RotateCw, Trash2, AlertTriangle, KeyRound } from "lucide-react";
import type { DroneSigningState } from "@/stores/signing-store";
import { KeyAgeNudge } from "../KeyAgeNudge";
import { SigningDebugSection } from "../SigningDebugSection";
import { FcSection } from "@/components/fc/shared/FcSection";

export interface SigningEnabledSectionProps {
  droneId: string;
  state: DroneSigningState;
  busy: boolean;
  error: string | null;
  onRotate: () => void;
  onDisable: () => void;
  onSettleNewKey: (fcHolds: "new" | "previous") => void;
  onSettleDisable: (signingOff: boolean) => void;
  onExport: () => void;
  /** What the last enrollment said about the node keeping the key; null when
   * no enrollment ran in this session. */
  nodeHoldsKey: boolean | null;
}

export function SigningEnabledSection({
  droneId,
  state,
  busy,
  error,
  onRotate,
  onDisable,
  onSettleNewKey,
  onSettleDisable,
  onExport,
  nodeHoldsKey,
}: SigningEnabledSectionProps) {
  const tr = useTranslations("fcPanels.signingEnabledSection");
  const settling = state.enrollmentState === "unconfirmed" || state.enrollmentState === "disable_unconfirmed";

  return (
    <FcSection>
      <KeyAgeNudge
        droneId={droneId}
        enrolledAt={state.enrolledAt}
        onRotate={onRotate}
        busy={busy}
      />
      <div className="flex items-center gap-2 text-text-primary">
        <Lock size={16} aria-hidden="true" className="text-status-success" />
        <span className="font-medium">{tr("signingEnabled")}</span>
      </div>
      <dl className="text-sm grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-text-secondary">
        <dt className="text-text-tertiary">{tr("keyFingerprint")}</dt>
        <dd className="font-mono">{state.keyId ?? "(unknown)"}</dd>
        <dt className="text-text-tertiary">{tr("enrolled")}</dt>
        <dd>{state.enrolledAt ?? "(unknown)"}</dd>
      </dl>
      <p className="text-xs text-text-tertiary">
        {tr("withAKeyInIts")}
      </p>

      {state.enrollmentState === "unconfirmed" && (
        <div role="alert" className="border border-status-warning/40 bg-status-warning/5 p-3 space-y-2">
          <div className="flex items-center gap-2 text-sm font-medium text-status-warning">
            <AlertTriangle size={14} aria-hidden="true" />
            {tr("theFlightControllerMayHold")}
          </div>
          <p className="text-xs text-text-secondary">
            This browser keeps both ({state.keyId ?? "new"} and {state.previousKeyId ?? "none"}) and signs with the new key.
            If commands from this browser are accepted, the flight controller took the new key. If they are rejected, it
            kept the previous one.
          </p>
          <div className="flex gap-2 flex-wrap">
            <button type="button" disabled={busy} onClick={() => onSettleNewKey("new")}
              className="px-3 py-1.5 text-sm border border-border-default hover:bg-bg-tertiary disabled:opacity-50">
              {tr("itHasTheNewKey")}
            </button>
            <button type="button" disabled={busy || !state.previousKeyId} onClick={() => onSettleNewKey("previous")}
              className="px-3 py-1.5 text-sm border border-border-default hover:bg-bg-tertiary disabled:opacity-50">
              {tr("itKeptThePreviousKey")}
            </button>
          </div>
        </div>
      )}

      {state.enrollmentState === "disable_unconfirmed" && (
        <div role="alert" className="border border-status-warning/40 bg-status-warning/5 p-3 space-y-2">
          <div className="flex items-center gap-2 text-sm font-medium text-status-warning">
            <AlertTriangle size={14} aria-hidden="true" />
            {tr("disableSentTheFlightController")}
          </div>
          <p className="text-xs text-text-secondary">
            {tr("thisBrowserKeepsTheKey")}
          </p>
          <div className="flex gap-2 flex-wrap">
            <button type="button" disabled={busy} onClick={() => onSettleDisable(true)}
              className="px-3 py-1.5 text-sm border border-border-default hover:bg-bg-tertiary disabled:opacity-50">
              {tr("signingIsOffForgetThe")}
            </button>
            <button type="button" disabled={busy} onClick={() => onSettleDisable(false)}
              className="px-3 py-1.5 text-sm border border-border-default hover:bg-bg-tertiary disabled:opacity-50">
              {tr("itIsStillSigningKeep")}
            </button>
          </div>
        </div>
      )}
      {nodeHoldsKey !== null && (
        <p className="text-xs text-text-tertiary">
          {nodeHoldsKey
            ? "The node kept the key and signs its own traffic."
            : "The key lives only in this browser; the node does not sign its own traffic."}
        </p>
      )}
      {error && (
        <div
          className="flex items-start gap-2 text-sm text-status-error"
          role="alert"
        >
          <AlertTriangle size={14} className="mt-0.5" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}
      <div className="flex gap-2 flex-wrap">
        <button
          type="button"
          className="px-3 py-1.5 text-sm border border-border-default hover:bg-bg-tertiary disabled:opacity-50 inline-flex items-center gap-1.5"
          onClick={onRotate}
          disabled={busy || settling}
        >
          <RotateCw size={14} aria-hidden="true" />
          {tr("rotateKey")}
        </button>
        <button
          type="button"
          className="px-3 py-1.5 text-sm border border-border-default hover:bg-bg-tertiary disabled:opacity-50 inline-flex items-center gap-1.5"
          onClick={onExport}
          disabled={busy || settling}
        >
          <KeyRound size={14} aria-hidden="true" />
          {tr("exportKey")}
        </button>
        <button
          type="button"
          className="px-3 py-1.5 text-sm border border-status-error/40 text-status-error hover:bg-status-error/10 disabled:opacity-50 inline-flex items-center gap-1.5"
          onClick={onDisable}
          disabled={busy || settling}
        >
          <Trash2 size={14} aria-hidden="true" />
          {tr("disableSigning")}
        </button>
      </div>
      <SigningDebugSection droneId={droneId} />
    </FcSection>
  );
}

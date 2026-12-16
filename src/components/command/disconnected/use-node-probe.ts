"use client";

/**
 * @module disconnected/use-node-probe
 * @description The one probe path behind every Add-a-node tab: one probe at a
 * time, aborted on unmount, with every pair-flow failure mapped to the
 * operator copy under `command.addNode.*`.
 * @license GPL-3.0-only
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import {
  probeAgent,
  PairClientError,
  type ProbeResult,
} from "@/lib/agent/local-pair-client";
import { isLoopbackHost } from "@/lib/nodes/loopback";

export interface NodeProbe {
  probing: boolean;
  probe: ProbeResult | null;
  probeError: string | null;
  /** The operator asked for this computer and nothing answered there. */
  localMissing: boolean;
  probeTarget: (raw: string) => Promise<void>;
  clearProbe: () => void;
  clearError: () => void;
}

export function useNodeProbe(): NodeProbe {
  const t = useTranslations("command.addNode");
  const [probing, setProbing] = useState(false);
  const [probe, setProbe] = useState<ProbeResult | null>(null);
  const [probeError, setProbeError] = useState<string | null>(null);
  const [localMissing, setLocalMissing] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  /** Every `PairClientError` code resolves to a message under
   * `command.addNode.*` that names a next action; the fallbacks are for a
   * non-pair-flow throw. */
  const describeFailure = useCallback(
    (e: unknown): string => {
      if (e instanceof PairClientError) {
        try {
          return t(e.code, e.details);
        } catch {
          return e.message;
        }
      }
      if (e instanceof Error) return e.message;
      return t("probeFailedError");
    },
    [t],
  );

  const probeTarget = useCallback(
    async (raw: string) => {
      const trimmed = raw.trim();
      // One probe at a time. The gate is the live controller, not the
      // `probing` state a callback closed over: a probe aborted by unmount
      // (React's development double mount included) must not block the next.
      if (!trimmed || (abortRef.current && !abortRef.current.signal.aborted)) return;

      setProbeError(null);
      setLocalMissing(false);
      setProbe(null);
      setProbing(true);
      const ctrl = new AbortController();
      abortRef.current = ctrl;

      try {
        const result = await probeAgent(trimmed, ctrl.signal);
        if (!ctrl.signal.aborted) setProbe(result);
      } catch (e) {
        if (ctrl.signal.aborted) return;
        setProbeError(describeFailure(e));
        // Asking for this computer and getting nothing has a specific fix,
        // and the surface offers it.
        setLocalMissing(isLoopbackHost(trimmed));
      } finally {
        // `probing` belongs to the newest probe. However this one ended, an
        // abort included, it clears the flag unless a newer probe took over.
        if (abortRef.current === ctrl) {
          abortRef.current = null;
          setProbing(false);
        }
      }
    },
    [describeFailure],
  );

  const clearProbe = useCallback(() => setProbe(null), []);
  const clearError = useCallback(() => setProbeError(null), []);

  return { probing, probe, probeError, localMissing, probeTarget, clearProbe, clearError };
}

/**
 * @module fc-setup/use-fc-setup
 * @description The setup wizard's live state for one drone: one
 * `GET /api/v1/fc-setup` read, then the setup stream folded in frame by frame,
 * plus the operator's requests (start, step action, re-run, abort, revert).
 * Each request applies the engine's reply at once, so the screen moves before
 * the next frame lands.
 *
 * {@link useDroneSetupTransport} picks the transport: the drone's agent on the
 * LAN (pairing key), the demo engine in demo mode, or none, in which case the
 * calibration panels keep their direct MAVLink path.
 * @license GPL-3.0-only
 */

"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { deviceIdFromNodeId } from "@/lib/agent/node-id";
import { resolveLanAgentUrl, resolvePairedApiKey } from "@/lib/agent/resolve-agent";
import { isDemoMode } from "@/lib/utils";
import { demoSetupTransport } from "@/lib/demo/lazy-clients";
import { useLocalNodesStore } from "@/stores/local-nodes-store";

import {
  abortWizard,
  fetchSetupStatus,
  rerunStep,
  revertToSnapshot,
  runStepAction,
  resumeWizard,
  setupFailureText,
  startWizard,
  type SetupTransport,
} from "./client";
import { applyFrame, needsFullStatus, withStep, withWizard } from "./parse";
import { agentSetupTransport } from "./transport";
import type { SetupStatus, SetupStep, SetupValue, Wizard } from "./types";

export interface FcSetupController {
  status: SetupStatus | null;
  /** True until the first read settles. */
  loading: boolean;
  /** The last failed read as display text (the engine's message, or "not
   *  available on this node" for a 503), or null. */
  loadError: string | null;
  /** The last refused or failed request, as display text, or null. */
  requestError: string | null;
  /** The request in flight (`<wizard>`, `<wizard>/<step>/<action>`, `revert`), or null. */
  busy: string | null;
  refresh: () => Promise<void>;
  /** Start (or start over) a wizard; resolves true when the engine took it. */
  start: (wizard: string) => Promise<boolean>;
  /** Continue an interrupted wizard; resolves true when the engine took it. */
  resume: (wizard: string) => Promise<boolean>;
  abort: (wizard: string) => Promise<void>;
  action: (step: SetupStep, actionId: string, args?: Record<string, SetupValue>) => Promise<void>;
  /** Run one step on its own (Settings › Aircraft setup, the calibration panels). */
  runStep: (wizard: string, step: string) => Promise<boolean>;
  /** Restore a parameter snapshot; resolves to the restored count, or null on failure. */
  revert: (snapshot: string) => Promise<number | null>;
}

/** The least time between the full status reads a stream frame triggers
 *  while the status lacks the FC's identity; keepalives arrive at 1 Hz, so
 *  this holds those reads to one every 2 s. */
const FRAME_REREAD_MS = 2000;

/** The setup transport for a drone, or null when it has no reachable agent. */
export function useDroneSetupTransport(droneId: string | null | undefined): SetupTransport | null {
  const nodes = useLocalNodesStore((s) => s.nodes);
  const deviceId = droneId ? deviceIdFromNodeId(droneId) ?? droneId : null;
  const agentUrl = deviceId ? resolveLanAgentUrl(deviceId) : null;
  const apiKey = deviceId ? resolvePairedApiKey(deviceId) : null;
  return useMemo(() => {
    if (!deviceId) return null;
    if (isDemoMode()) return demoSetupTransport(deviceId);
    return agentUrl ? agentSetupTransport({ baseUrl: agentUrl, apiKey }) : null;
    // `nodes` is the reactive trigger for the resolvers, which read the store.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deviceId, agentUrl, apiKey, nodes]);
}

export function useFcSetup(transport: SetupTransport | null): FcSetupController {
  const [status, setStatus] = useState<SetupStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const live = useRef(true);
  const statusRef = useRef<SetupStatus | null>(null);
  /** A read is in flight; the last read failed; when the last read started. */
  const reading = useRef(false);
  const failed = useRef(false);
  const lastRead = useRef(0);
  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  const refresh = useCallback(async () => {
    if (!transport) return;
    reading.current = true;
    lastRead.current = Date.now();
    try {
      const next = await fetchSetupStatus(transport);
      failed.current = false;
      if (!live.current) return;
      setStatus(next);
      setLoadError(null);
    } catch (err) {
      failed.current = true;
      if (live.current) setLoadError(setupFailureText(err));
    } finally {
      reading.current = false;
      if (live.current) setLoading(false);
    }
  }, [transport]);

  useEffect(() => {
    live.current = true;
    if (!transport) return;
    void refresh();
    // Each (re)connect re-reads the whole status. A frame re-reads it while
    // the last read failed or had no FC identity (taken while the agent was
    // restarting): frames never carry the uid or firmware, so the screen
    // would otherwise stay stale until a reload.
    const stop = transport.openStream(
      (frame) => {
        setStatus((s) => (s ? applyFrame(s, frame) : s));
        const due = !reading.current && Date.now() - lastRead.current >= FRAME_REREAD_MS;
        if (due && (failed.current || needsFullStatus(statusRef.current))) void refresh();
      },
      () => void refresh(),
    );
    return () => {
      live.current = false;
      stop();
    };
  }, [transport, refresh]);

  const request = useCallback(async <T,>(key: string, run: (t: SetupTransport) => Promise<T>): Promise<T | null> => {
    if (!transport) return null;
    setBusy(key);
    setRequestError(null);
    try {
      return await run(transport);
    } catch (err) {
      if (live.current) setRequestError(setupFailureText(err));
      return null;
    } finally {
      if (live.current) setBusy(null);
    }
  }, [transport]);

  const applyWizard = (w: Wizard | null): boolean => {
    if (w) setStatus((s) => (s ? withWizard(s, w) : s));
    return w !== null;
  };
  const applyStep = (step: SetupStep | null): boolean => {
    if (step) setStatus((s) => (s ? withStep(s, step) : s));
    return step !== null;
  };

  return {
    status,
    loading: transport ? loading : false,
    loadError,
    requestError,
    busy,
    refresh,
    start: async (wizard) => applyWizard(await request(wizard, (t) => startWizard(t, wizard))),
    resume: async (wizard) => applyWizard(await request(wizard, (t) => resumeWizard(t, wizard))),
    abort: async (wizard) => {
      applyWizard(await request(wizard, (t) => abortWizard(t, wizard)));
    },
    action: async (step, actionId, args) => {
      applyStep(
        await request(`${step.wizard}/${step.step}/${actionId}`, (t) =>
          runStepAction(t, step.wizard, step.step, actionId, args),
        ),
      );
    },
    runStep: async (wizard, step) =>
      applyStep(await request(`${wizard}/${step}/run`, (t) => rerunStep(t, wizard, step))),
    revert: async (snapshot) => {
      const restored = await request("revert", (t) => revertToSnapshot(t, snapshot));
      if (restored !== null) await refresh();
      return restored;
    },
  };
}

/** The setup controller for a drone when its agent's setup engine answers
 *  (an identified FC), else null: callers then keep their MAVLink path. */
export function useAgentFcSetup(droneId: string | null | undefined): FcSetupController | null {
  const transport = useDroneSetupTransport(droneId);
  const setup = useFcSetup(transport);
  return transport && setup.status?.uid ? setup : null;
}

/** A step of a wizard in the current status, or null. */
export function findStep(status: SetupStatus | null, wizard: string, step: string): SetupStep | null {
  return status?.wizards.find((w) => w.id === wizard)?.steps.find((s) => s.step === step) ?? null;
}

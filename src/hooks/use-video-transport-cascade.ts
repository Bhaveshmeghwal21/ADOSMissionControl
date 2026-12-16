/**
 * @module use-video-transport-cascade
 * @description Video transport cascade hook.
 *
 * Decides which transport to use for the active video stream based on user
 * preference (auto / pinned mode / off) and tries each one with per-mode
 * timeout. Auto mode tries LAN Direct WHEP. A pinned mode tries only the
 * chosen transport and surfaces the error if it fails.
 *
 * Replaces the inline transport-selection logic that previously lived in
 * VideoFeedCard's useEffect. Extracted so it can be unit-tested in
 * isolation and reused by every video surface.
 *
 * ## Holding the shared stream
 *
 * `startStream` takes a hold on the shared receive session and `stopStream`
 * releases one, so this hook must release exactly what it took. It used to
 * call `stopStream()` unconditionally from its cleanup — including for the
 * effect runs that bail before connecting (`off`, `!enabled`, no video
 * element) — which, with several instances of this hook mounted on the same
 * feed, meant one surface's unmount tore down another surface's live stream.
 * `holdsSession` is what makes the release symmetric.
 *
 * ## Hero profile
 *
 * While a surface wants the connected drone's LAN Direct feed (enabled, a
 * video element, the node's own WHEP origin with its pairing key, plain-http
 * page), the hook holds the drone on the `hero` video profile (see
 * `video/hero-profile-hold`). Every caller is a detail surface of the focused
 * drone; the fleet grid's tiles use their own session and never promote.
 *
 * All mutable cascade state lives in useRef to survive Turbopack HMR
 * cleanly. Module-level globals get reset on HMR.
 *
 * @license GPL-3.0-only
 */

"use client";

import { useEffect, useState } from "react";
import { startStream, stopStream } from "@/lib/video/webrtc-client";
import { useVideoStore, type VideoTransport } from "@/stores/video-store";
import { useAgentConnectionStore } from "@/stores/agent-connection";
import { whepKeyFor } from "@/lib/video/webrtc/whep-auth";
import { acquireHeroProfile } from "@/lib/video/hero-profile-hold";
import { streamQualityFor, useStreamQualityStore } from "@/lib/cockpit/stream-quality";
import { useDroneManager } from "@/stores/drone-manager";
import { targetRoute } from "@/lib/nodes/target-reach";

type TransportMode = "auto" | "lan-whep" | "off";

interface CascadeOpts {
  agentWhepUrl: string | null;     // from heartbeat / poll
  transportMode: TransportMode;    // user preference
  videoEl: HTMLVideoElement | null;
  retryKey: number;                // bump to force re-cascade
  enabled: boolean;                // false when video service not running
  /** The surface wants the drone on hero. Unlike `enabled` it does not follow
   *  transient session states: a pipeline restart, a missing element during a
   *  remount or a status gap must not release the hold, because the release
   *  drops the drone to thumbnail and the next hold respawns the encoder. */
  holdHero: boolean;
}

export interface CascadeResult {
  state: "idle" | "connecting" | "connected" | "failed";
  activeTransport: VideoTransport;
  error: string | null;
}

// LAN timeout (ms). WHEP POST + WebRTC answer + ICE connect + first video
// frame can take 5-8s on real hardware even on the same LAN.
const LAN_TIMEOUT_MS = 10_000;

export function useVideoTransportCascade(opts: CascadeOpts): CascadeResult {
  const {
    agentWhepUrl,
    transportMode,
    videoEl,
    retryKey,
    enabled,
    holdHero,
  } = opts;

  const [state, setState] = useState<CascadeResult["state"]>("idle");
  const [activeTransport, setActiveTransport] = useState<VideoTransport>("unknown");
  const [error, setError] = useState<string | null>(null);
  const agentUrl = useAgentConnectionStore((s) => s.agentUrl);
  const agentApiKey = useAgentConnectionStore((s) => s.apiKey);
  const whepApiKey = whepKeyFor(agentWhepUrl, agentUrl, agentApiKey);
  const agentClient = useAgentConnectionStore((s) => s.client);
  // Held for as long as the surface wants the LAN feed, not only while a
  // connection is up: the profile switch respawns the encoder, and a hold tied
  // to "connected" would let that reconnect demote the drone again.
  // The operator's Stream quality for the focused drone: Auto takes no hold.
  const selectedDroneId = useDroneManager((s) => s.selectedDroneId);
  const quality = useStreamQualityStore((s) => streamQualityFor(s.byDrone, selectedDroneId));
  // The hero profile rides the agent's own WHEP front, so it holds only when
  // this page reaches that base directly (any base from a plain page; an
  // https Tailscale, loopback or Local Network Access base from a secure one).
  const heroEligible =
    quality === "high" &&
    holdHero &&
    whepApiKey !== null &&
    (transportMode === "auto" || transportMode === "lan-whep") &&
    typeof window !== "undefined" &&
    !!agentUrl &&
    targetRoute(agentUrl) !== "blocked";

  useEffect(() => {
    if (!heroEligible || !agentUrl || !agentClient) return;
    return acquireHeroProfile(agentUrl, agentClient);
  }, [heroEligible, agentUrl, agentClient]);

  useEffect(() => {
    // Whether THIS effect run holds a hold on the shared session. Only a run
    // that acquired one may release one; see the module note.
    let holdsSession = false;
    // The element THIS run actually attached a stream to, if any. Only such a
    // run may detach it. An unconditional clear in the cleanup blanked a pane
    // whose stream was still live and still being delivered — the effect
    // re-runs whenever `enabled` flips, and the `!enabled` branch exists
    // precisely to leave an active session alone, so the cleanup was undoing
    // the branch's whole purpose: a black rectangle with `isStreaming` still
    // true, i.e. no placeholder either.
    let attachedEl: HTMLVideoElement | null = null;

    if (transportMode === "off") {
      // The operator turned video off on this surface. The hold this
      // surface had was already released by the previous run's cleanup when
      // the deps changed, and the connection goes when the LAST hold goes —
      // so switching one pane off no longer blanks another pane that is
      // still watching.
      if (videoEl) videoEl.srcObject = null;
      setState("idle");
      setActiveTransport("off");
      setError(null);
      return () => {
        if (holdsSession) void stopStream();
      };
    }
    if (!enabled) {
      // Agent reports not-running, but DON'T tear down an active WebRTC
      // session. The WebRTC connection is independent of the agent HTTP
      // poll. A transient mediamtx probe timeout should not kill a healthy
      // stream. The pc.onconnectionstatechange handler is the authority
      // on whether the stream is actually dead.
      // Just stop auto-reconnecting — don't touch the active stream.
      setState("idle");
      setError(null);
      return () => {
        if (holdsSession) void stopStream();
      };
    }
    if (!videoEl) {
      return () => {
        if (holdsSession) void stopStream();
      };
    }

    // Per-run cancellation token. Each effect invocation
    // gets its OWN local `cancelled` flag (closed-over by runCascade) plus
    // its own AbortController. The cleanup function flips THIS run's token,
    // not a shared ref, so a previous run can never reset the new run's
    // cancellation. The AbortController aborts the underlying webrtc-client
    // operation so it bails at its next checkpoint instead of running to
    // completion in the background.
    let cancelled = false;
    const controller = new AbortController();

    setState("connecting");
    setError(null);

    const cascade: VideoTransport[] =
      transportMode === "auto"
        ? agentWhepUrl
          ? ["lan-whep"]
          : []
        : [transportMode];

    // Per-mode timeout handle so we can clear it on success/abort
    let modeTimeoutHandle: ReturnType<typeof setTimeout> | null = null;

    async function tryMode(mode: VideoTransport): Promise<MediaStream | null> {
      const timeoutMs = LAN_TIMEOUT_MS;
      const label = "LAN Direct";

      // Per-mode AbortController so timing out one mode doesn't abort the
      // whole cascade.
      const modeController = new AbortController();
      // Forward the cascade-level abort to the per-mode controller.
      const onCascadeAbort = () => modeController.abort();
      controller.signal.addEventListener("abort", onCascadeAbort, { once: true });

      modeTimeoutHandle = setTimeout(() => {
        modeController.abort();
      }, timeoutMs);

      try {
        if (mode === "lan-whep") {
          if (!agentWhepUrl) {
            throw new Error("LAN Direct unavailable: no agent WHEP URL");
          }
          return await startStream(agentWhepUrl, modeController.signal, whepApiKey);
        }
        return null;
      } catch (err) {
        const isAbort = err instanceof DOMException && err.name === "AbortError";
        const isTimeout = isAbort && !controller.signal.aborted;
        const msg = isTimeout
          ? `${label} timeout after ${timeoutMs / 1000}s`
          : err instanceof Error ? err.message : String(err);
        console.log(`[transport-cascade] ${mode} failed: ${msg}`);
        // Report descriptive health so the dropdown shows the real failure,
        // not generic "Cancelled" from the AbortError classification.
        if (isTimeout) {
          useVideoStore.getState().setTransportHealth(mode as VideoTransport, {
            state: "failed",
            lastErrorCode: "cascade-timeout",
            lastError: msg,
          });
        }
        return null;
      } finally {
        if (modeTimeoutHandle) {
          clearTimeout(modeTimeoutHandle);
          modeTimeoutHandle = null;
        }
        controller.signal.removeEventListener("abort", onCascadeAbort);
      }
    }

    async function runCascade() {
      let lastErrorMode: VideoTransport | null = null;
      for (const mode of cascade) {
        if (cancelled) return;
        setActiveTransport(mode);
        const stream = await tryMode(mode);
        // A resolved stream means `startStream` handed this run a hold on
        // the shared session, whatever happens next.
        if (stream) holdsSession = true;
        if (cancelled) {
          // We were cancelled mid-mode. If a stream slipped through despite
          // the abort (rare race), give the hold back. The connection only
          // closes if nothing else is holding it.
          if (stream) {
            holdsSession = false;
            void stopStream();
            if (videoEl) videoEl.srcObject = null;
          }
          return;
        }
        if (stream) {
          // videoEl was non-null at effect entry, but defensively null-check
          // anyway: a caller could pass a ref that unmounted mid-cascade.
          if (!videoEl) {
            // Do NOT stop the tracks here. They belong to the shared
            // session, which other surfaces may be rendering; stopping them
            // would blank those. Releasing the hold is the whole of this
            // run's obligation.
            holdsSession = false;
            void stopStream();
            setState("failed");
            setActiveTransport("unknown");
            setError("Video element unavailable");
            return;
          }
          videoEl.srcObject = stream;
          attachedEl = videoEl;
          setState("connected");
          setActiveTransport(mode);
          setError(null);
          return;
        }
        lastErrorMode = mode;
      }
      // All modes exhausted
      if (cancelled) return;
      const health = useVideoStore.getState().transportHealth;
      const lastErr = lastErrorMode ? health[lastErrorMode]?.lastError : null;
      setState("failed");
      setActiveTransport("unknown");
      setError(
        transportMode === "auto"
          ? `All transports failed${lastErr ? `: ${lastErr}` : ""}`
          : lastErr ?? "Connection failed",
      );
    }

    runCascade();

    return () => {
      cancelled = true;
      controller.abort();
      if (modeTimeoutHandle) {
        clearTimeout(modeTimeoutHandle);
        modeTimeoutHandle = null;
      }
      // Release only what this run took. An unconditional release here is
      // what let one surface's unmount close another surface's connection.
      if (holdsSession) {
        holdsSession = false;
        void stopStream();
      }
      // Detach only an element THIS run attached, and only when it is also
      // giving the session hold back. A run that never drove the element
      // (the `!enabled` debounce flipping, a dep change while another surface
      // owns the feed) must leave a live MediaStream attached.
      if (attachedEl) {
        attachedEl.srcObject = null;
        attachedEl = null;
      }
    };
  }, [
    agentWhepUrl,
    whepApiKey,
    transportMode,
    videoEl,
    retryKey,
    enabled,
  ]);

  return { state, activeTransport, error };
}

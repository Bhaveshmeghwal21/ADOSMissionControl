import { applyFullStatus } from "../apply-full-status";
import { nextPollDelay, POLL_BASE_MS, POLL_BASE_RELAY_MS } from "../poll-backoff";
import type { SliceGet, SliceSet } from "./connect";

// Module-level cleanup function for the tab visibility listener. Lives outside
// the store because Zustand's strict typing doesn't allow ad-hoc extra fields.
let _visibilityCleanup: (() => void) | undefined;

/** Body of the slice's `startPolling` action. */
export function startAgentPolling(set: SliceSet, get: SliceGet): void {
  get().stopPolling();

  // The loop self-reschedules only after `poll` settles, so a slow/hung
  // poll can never overlap the next tick. `inFlight` is a second guard for
  // the immediate re-poll paths (tab-visibility) that fire `poll()`
  // outside the scheduler. `stopped` lets teardown halt rescheduling even
  // if a poll is mid-flight.
  let inFlight = false;
  let stopped = false;

  const poll = async () => {
    // Pause polling when browser tab is hidden to save bandwidth/battery.
    if (typeof document !== "undefined" && document.hidden) return;

    const client = get().client;
    if (!client) return;
    const pollNodeDeviceId = get().nodeDeviceId;

    /**
     * True when the connection this poll was started for is still the live
     * one.
     *
     * The awaits below can settle AFTER `disconnect()` or after the operator
     * switched nodes. Applying then resurrected `connected: true` on a
     * deliberately closed connection and filed the OLD agent's payload under
     * the NEW node's id.
     */
    const stillOurs = () =>
      get().client === client && get().nodeDeviceId === pollNodeDeviceId;

    // Drop overlapping invocations rather than stacking pending sockets.
    if (inFlight) return;
    inFlight = true;

    try {
      // Time the request as the control-plane RTT surface. The LAN-direct
      // status round-trip is the cheapest always-available timing signal;
      // it is FC-independent (transport latency to the agent, not to the
      // flight controller). Cloud-relay mode has no client, so this only
      // ever runs on the LAN-direct path.
      const rttStart =
        typeof performance !== "undefined" ? performance.now() : Date.now();
      const full = await client.getFullStatus();
      // The await settled; the connection may have been torn down or
      // re-pointed at another node while it was in flight.
      if (!stillOurs()) return;
      const rttEnd =
        typeof performance !== "undefined" ? performance.now() : Date.now();
      get().setControlRttMs(Math.max(0, Math.round(rttEnd - rttStart)));
      applyFullStatus(full, get().agentUrl, pollNodeDeviceId);
      get().noteFetchSuccess();
    } catch {
      // A poll from a connection that has since been closed or re-pointed
      // must not count against the node now selected.
      if (stillOurs()) get().noteFetchFailure();
    } finally {
      inFlight = false;
    }
  };

  // One scheduled tick: run the poll, then arm the next one from the
  // failure-derived delay. Self-rescheduling (vs a flat setInterval)
  // guarantees a slow poll never overlaps its successor and that a dead
  // host backs off instead of being hammered at the base cadence.
  const tick = async () => {
    if (stopped) return;
    await poll();
    if (stopped) return;
    const delay = nextPollDelay(
      get().consecutiveFailures,
      get().relay ? POLL_BASE_RELAY_MS : POLL_BASE_MS,
    );
    const handle = setTimeout(tick, delay);
    set({ pollInterval: handle });
  };

  // Run the first poll immediately, then let the loop self-reschedule.
  void tick();

  // Pause/resume on tab visibility change.
  if (typeof document !== "undefined") {
    const onVisibility = () => {
      if (!document.hidden) {
        // Tab became visible: poll immediately for fresh data. The
        // in-flight guard keeps this from doubling up with a tick.
        void poll();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    // Store the cleanup function. Flipping `stopped` here too means a
    // pending in-flight poll can no longer arm a successor after teardown.
    _visibilityCleanup = () => {
      stopped = true;
      document.removeEventListener("visibilitychange", onVisibility);
    };
  } else {
    // No document (SSR/Node): teardown still needs to stop rescheduling.
    _visibilityCleanup = () => {
      stopped = true;
    };
  }
}

/** Body of the slice's `stopPolling` action. */
export function stopAgentPolling(set: SliceSet, get: SliceGet): void {
  const { pollInterval } = get();
  if (pollInterval) {
    // The handle is a self-rescheduling setTimeout, not a setInterval.
    clearTimeout(pollInterval);
    set({ pollInterval: null });
  }
  // Clean up visibility listener and flip the loop's stop flag so a poll
  // mid-flight cannot arm the next tick after teardown.
  if (_visibilityCleanup) {
    _visibilityCleanup();
    _visibilityCleanup = undefined;
  }
}

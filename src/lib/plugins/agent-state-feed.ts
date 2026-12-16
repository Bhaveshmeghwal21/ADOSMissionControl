"use client";

/**
 * @module plugins/agent-state-feed
 * @description Feeds one plugin's agent-published state on one node into the
 * GCS plugin event bus, under the plugin's agent-state origin for that node,
 * while any mount wants it. The agent's plugin host writes the latest event
 * per topic (including `telemetry.extend` channels as `telemetry.<channel>`)
 * into the plugin's state sidecar; this reads it from the node itself:
 * `GET /api/plugins/{id}/state`, reached the way every inline call reaches a
 * node (direct, the ground station's relay, or the same-origin proxy on an
 * HTTPS page).
 *
 * It works for any node profile. One poll runs per (node, plugin), however
 * many mounts hold it, and stops when the last lets go. A topic is published
 * only when its `ts_ms` changes, so a steady sidecar does not replay, and it
 * goes out with that `ts_ms` on it ({@link agentStatePayload}) so a plugin
 * ages each report from the drone's own report time.
 *
 * @license GPL-3.0-only
 */

import type { PluginStateResponse } from "@/lib/agent/plugin-client-types";
import { isDemoMode } from "@/lib/utils";
import { agentStateOrigin, agentStatePayload, publishPluginEvent } from "./event-bus";
import { pluginClientForReach, resolveNodeAgentReach } from "./node-agent-reach";

/** Poll cadence, matching the local skill-state egress. */
export const AGENT_STATE_POLL_MS = 750;

interface Feed {
  refs: number;
  timer: ReturnType<typeof setInterval>;
  inFlight: boolean;
  /** Last published `ts_ms` per topic. */
  published: Map<string, number>;
}

const feeds = new Map<string, Feed>();

/** The node's current plugin state, or null when it has no reach or the
 * poll failed. */
async function readState(pluginId: string, deviceId: string): Promise<PluginStateResponse | null> {
  const reach = resolveNodeAgentReach(deviceId);
  if (!reach) return null;
  return pluginClientForReach(reach).getState(pluginId).catch(() => null);
}

async function tick(key: string, feed: Feed, pluginId: string, deviceId: string): Promise<void> {
  if (feed.inFlight) return;
  feed.inFlight = true;
  try {
    const state = await readState(pluginId, deviceId);
    if (!state || feeds.get(key) !== feed) return;
    const origin = agentStateOrigin(pluginId, deviceId);
    for (const [topic, entry] of Object.entries(state)) {
      // The answer is the agent's current state and goes out on any change,
      // an older stamp included (the agent clock stepped back after a power
      // cycle or a clock fix).
      const last = feed.published.get(topic);
      if (last !== undefined && entry.ts_ms === last) continue;
      feed.published.set(topic, entry.ts_ms);
      publishPluginEvent(topic, agentStatePayload(entry.payload, entry.ts_ms), origin);
    }
  } finally {
    feed.inFlight = false;
  }
}

/**
 * Hold the state feed for `pluginId` on `deviceId` (a bare agent device id).
 * Returns the release; the last release stops the poll. Inert in demo mode.
 */
export function acquireAgentStateFeed(pluginId: string, deviceId: string): () => void {
  if (isDemoMode()) return () => {};
  const key = `${deviceId}|${pluginId}`;
  let feed = feeds.get(key);
  if (feed) {
    feed.refs += 1;
  } else {
    const created: Feed = {
      refs: 1,
      inFlight: false,
      published: new Map(),
      timer: setInterval(() => void tick(key, created, pluginId, deviceId), AGENT_STATE_POLL_MS),
    };
    feeds.set(key, created);
    void tick(key, created, pluginId, deviceId);
    feed = created;
  }
  const held = feed;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    held.refs -= 1;
    if (held.refs > 0) return;
    clearInterval(held.timer);
    if (feeds.get(key) === held) feeds.delete(key);
  };
}

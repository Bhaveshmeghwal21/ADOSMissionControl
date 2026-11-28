"use client";

/**
 * @module plugins/use-frame-event-channels
 * @description The one-way host-to-plugin event channels of a plugin iframe.
 * Every event goes out through the frame's bridge (`bridge.pushEvent`), so the
 * envelope shape lives in one place; each channel re-posts its latest value
 * when the frame document loads, so a value that changed before the document
 * was ready is not lost.
 * @license GPL-3.0-only
 */

import { useEffect, type RefObject } from "react";

import { PluginAgentClient } from "@/lib/agent/plugin-client";
import { deviceIdFromNodeId } from "@/lib/agent/node-id";
import { resolveLanAgent } from "@/lib/agent/resolve-agent";
import { acquireAgentStateFeed } from "@/lib/plugins/agent-state-feed";
import { usePluginConfigCache } from "@/lib/plugins/config-cache";
import {
  agentStateOrigin,
  isReservedEventTopic,
  subscribePluginEvent,
} from "@/lib/plugins/event-bus";
import { isDemoMode } from "@/lib/utils";

/** Sends one host event to the frame (the bridge's `pushEvent`). */
export type FramePush = (method: string, capability: string, args: unknown) => void;

/** A host event: the method the SDK listens on, its capability, its payload. */
export interface FrameEvent {
  method: string;
  capability: string;
  args: unknown;
}

/**
 * Post `event` to the frame now, on every change, and again when the frame
 * document loads. Nothing is sent while `event` is null.
 */
export function useFrameEvent(
  iframeRef: RefObject<HTMLIFrameElement | null>,
  push: FramePush,
  event: FrameEvent | null | undefined,
): void {
  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe || !event) return;
    const post = () => push(event.method, event.capability, event.args);
    iframe.addEventListener("load", post);
    post();
    return () => iframe.removeEventListener("load", post);
  }, [iframeRef, push, event]);
}

/**
 * Seed the plugin's config from the agent's own read-back on mount, so a
 * setting written in an earlier session (or from another GCS) reaches the
 * plugin's UI. A drone with no LAN agent leaves the plugin on its defaults
 * until a write here records a value.
 */
export function useAgentConfigSeed(agentId: string | null | undefined, pluginId: string): void {
  useEffect(() => {
    if (!agentId || isDemoMode()) return;
    const agent = resolveLanAgent(agentId);
    if (!agent) return;
    let cancelled = false;
    new PluginAgentClient(agent.agentUrl, agent.apiKey)
      .getConfig(pluginId)
      .then((values) => {
        if (!cancelled) usePluginConfigCache.getState().seed(agentId, pluginId, values);
      })
      .catch(() => {
        // Unreadable (plugin host down, node unreachable): keep what is known.
      });
    return () => {
      cancelled = true;
    };
  }, [agentId, pluginId]);
}

/**
 * Forward this plugin's own agent-published state on this drone as host
 * events whose method is the topic, which is what the SDK's
 * `ctx.events.subscribe(topic)` listens for. The host holds the node's
 * agent-state feed while the frame is mounted, so the state arrives however
 * the node is reached (its fresh heartbeat slice when signed in, the same
 * source the native HUD reads; else the node itself), each report once with
 * the agent's report time on it. The latest report per topic is posted again
 * when the frame document loads, so a report that arrived before the document
 * was ready is not lost; it carries its own time, so the plugin does not take
 * it for a new one. Only this plugin's own state on this drone reaches it, so
 * no grant is needed; host-reserved namespaces are never forwarded so a state
 * topic cannot pose as a host push.
 */
export function useAgentStateForward(
  iframeRef: RefObject<HTMLIFrameElement | null>,
  push: FramePush,
  pluginId: string,
  agentId: string | null | undefined,
): void {
  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe || !agentId) return;
    const origin = agentStateOrigin(pluginId, agentId);
    const latest = new Map<string, unknown>();
    const off = subscribePluginEvent("*", pluginId, (payload, topic, from) => {
      if (from !== origin || isReservedEventTopic(topic)) return;
      latest.set(topic, payload);
      push(topic, "", payload);
    });
    const replay = () => {
      for (const [topic, payload] of latest) push(topic, "", payload);
    };
    iframe.addEventListener("load", replay);
    const release = acquireAgentStateFeed(pluginId, deviceIdFromNodeId(agentId) ?? agentId);
    return () => {
      off();
      release();
      iframe.removeEventListener("load", replay);
    };
  }, [iframeRef, push, pluginId, agentId]);
}

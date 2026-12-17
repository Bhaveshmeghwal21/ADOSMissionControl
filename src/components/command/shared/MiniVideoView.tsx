"use client";

/**
 * @module MiniVideoView
 * @description Compact video thumbnail for the Drone Context Rail.
 * Shows live video via WebRTC WHEP.
 *
 * The WHEP half goes through {@link useSingletonAgentVideo}, the same
 * connection brain the cockpit `VideoCanvas` and the focused-drone
 * `VideoFeedCard` use. It previously called `startStream()` off the barrel
 * directly with its own connect timeout and its own retry key, which made it
 * a fourth independent negotiation of a stream the other three were already
 * watching — and since `startStream` used to close the incumbent connection
 * first, mounting this rail blanked the cockpit. The session registry now
 * shares one connection per stream identity, but sharing it is not a reason
 * to keep a second path to it: this thumbnail also had no stall recovery and
 * no backoff, which the shared hook has.
 *
 * Detections for the shown camera draw over the thumbnail through the shared
 * HUD target layer (`DetectionOverlay`, cropped like the `object-cover` video).
 *
 * @license GPL-3.0-only
 */

import { useCallback, useState } from "react";
import { VideoOff, Loader2 } from "lucide-react";
import { useAgentConnectionStore } from "@/stores/agent-connection";
import { useSettingsStore } from "@/stores/settings-store";
import { useSingletonAgentVideo } from "@/hooks/use-singleton-agent-video";
import { useResolvedAgentVideo } from "@/hooks/use-resolved-agent-video";
import { nodeIdForDevice } from "@/lib/agent/node-id";
import { DetectionOverlay } from "@/components/vision/DetectionOverlay";

export function MiniVideoView() {
  const nodeDeviceId = useAgentConnectionStore((s) => s.nodeDeviceId);
  // Singleton store, else the funnelled feed a paired ground station relays.
  const { whepUrl: agentWhepUrl, videoState: agentVideoState } =
    useResolvedAgentVideo(nodeDeviceId);
  const transportMode = useSettingsStore((s) => s.videoTransportMode);

  // Callback ref so the cascade re-runs once the <video> element mounts. A
  // plain ref never triggers a render, so the hook would never see it.
  const [videoEl, setVideoEl] = useState<HTMLVideoElement | null>(null);
  const setVideoRef = useCallback((el: HTMLVideoElement | null) => {
    setVideoEl(el);
  }, []);

  const session = useSingletonAgentVideo({
    whepUrl: agentWhepUrl,
    transportMode,
    videoEl,
    agentVideoState,
  });
  const directStreaming = session.state === "connected";
  const connecting = session.state === "connecting";

  if (agentWhepUrl && agentVideoState === "running") {
    return (
      <div className="relative rounded border border-border-default bg-bg-tertiary overflow-hidden">
        <video
          ref={setVideoRef}
          autoPlay
          muted
          playsInline
          className="w-full h-[112px] object-cover bg-media"
        />
        {nodeDeviceId && <DetectionOverlay droneId={nodeIdForDevice(nodeDeviceId)} fit="cover" />}
        {!directStreaming && (
          <div className="absolute inset-0 flex items-center justify-center text-text-tertiary">
            <div className="flex flex-col items-center gap-1">
              {connecting ? (
                <Loader2 size={18} className="animate-spin text-accent-primary" />
              ) : (
                <VideoOff size={18} />
              )}
              <span className="text-[10px]">{connecting ? "CONNECTING..." : "NO SIGNAL"}</span>
            </div>
          </div>
        )}
      </div>
    );
  }

  // No video available
  return (
    <div className="rounded border border-border-default bg-bg-tertiary overflow-hidden">
      <div className="flex items-center justify-center h-[112px] text-text-tertiary">
        <div className="flex flex-col items-center gap-1">
          <VideoOff size={18} />
          <span className="text-[10px]">NO SIGNAL</span>
        </div>
      </div>
    </div>
  );
}

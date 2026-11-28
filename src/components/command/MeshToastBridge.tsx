"use client";

/**
 * @module MeshToastBridge
 * @description Subscribes to the mesh + pairing event stream and fires
 * toast notifications for transient changes the operator should notice:
 * receiver unreachable, gateway failover, mesh partitioned, relay revoked.
 * Mounted once at the app shell level so toasts surface from any tab.
 * @license GPL-3.0-only
 */

import { useEffect, useEffectEvent, useRef } from "react";
import { useTranslations } from "next-intl";
import { useToast } from "@/components/ui/toast";
import { useGroundStationStore } from "@/stores/ground-station-store";
import { useAgentConnectionStore } from "@/stores/agent-connection";

const RECENT_DEDUP_MS = 1500;
const DEDUP_MAX_KEYS = 100;

export function MeshToastBridge() {
  const t = useTranslations("toast.mesh");
  const { toast } = useToast();
  const meshHealth = useGroundStationStore((s) => s.mesh.health);
  const selectedGateway = useGroundStationStore((s) => s.mesh.selectedGateway);
  const focusedNode = useAgentConnectionStore((s) => s.nodeDeviceId);

  const partitionedRef = useRef<boolean>(false);
  const gatewayRef = useRef<string | null>(null);
  const lastTransientTsRef = useRef<number>(0);
  const lastFireRef = useRef<Record<string, number>>({});
  const lastTransient = useGroundStationStore((s) => s.mesh.lastTransientEvent);

  const fire = useEffectEvent((key: string, message: string, status: "warning" | "info" | "error") => {
    const now = Date.now();
    const store = lastFireRef.current;
    if (store[key] && now - store[key] < RECENT_DEDUP_MS) {
      return;
    }
    store[key] = now;
    // Cap the dedup store so a long-running session does not leak
    // memory per transient event id (e.g., every relay_revoked gets a
    // unique timestamp-based key). Evict the oldest entries when we
    // cross the soft cap.
    const keys = Object.keys(store);
    if (keys.length > DEDUP_MAX_KEYS) {
      const sorted = keys.sort((a, b) => store[a] - store[b]);
      const evictCount = keys.length - DEDUP_MAX_KEYS;
      for (let i = 0; i < evictCount; i += 1) {
        delete store[sorted[i]];
      }
    }
    toast(message, status);
  });

  // A node switch is not a transition: re-baseline the refs to whatever the
  // newly focused ground station reports, so its first reading is never
  // compared against the previous node's. Declared before the transition
  // effects so it runs first in the same commit.
  const rebaseline = useEffectEvent(() => {
    partitionedRef.current = meshHealth?.partition ?? false;
    gatewayRef.current = selectedGateway;
  });
  useEffect(() => {
    rebaseline();
  }, [focusedNode]);

  // Partition status transitions.
  const onPartition = useEffectEvent((partition: boolean | undefined) => {
    if (partition === undefined) {
      partitionedRef.current = false;
      return;
    }
    if (partition && !partitionedRef.current) {
      fire("partitioned", t("partitioned"), "error");
    }
    partitionedRef.current = partition;
  });
  useEffect(() => {
    onPartition(meshHealth?.partition);
  }, [meshHealth?.partition]);

  // Gateway failover transitions.
  useEffect(() => {
    if (selectedGateway === gatewayRef.current) return;
    const previous = gatewayRef.current;
    gatewayRef.current = selectedGateway;
    if (previous && selectedGateway && previous !== selectedGateway) {
      fire(
        `gw-${selectedGateway}`,
        t("gatewayFailover", { to: selectedGateway }),
        "info",
      );
    }
  }, [selectedGateway, t]);

  // Transient toast-worthy events (receiver_unreachable, relay_revoked).
  const onTransient = useEffectEvent((event: NonNullable<typeof lastTransient>) => {
    if (event.ts <= lastTransientTsRef.current) return;
    lastTransientTsRef.current = event.ts;
    if (event.kind === "receiver_unreachable") {
      const last = (event.payload?.last_receiver as string) || "";
      fire(
        `recv-unreachable-${event.ts}`,
        t("receiverUnreachable", { id: last || "?" }),
        "warning",
      );
    } else if (event.kind === "relay_revoked") {
      const id = (event.payload?.device_id as string) || "?";
      fire(
        `relay-revoked-${event.ts}`,
        t("relayRevoked", { id }),
        "info",
      );
    } else if (event.kind === "relay_disconnected") {
      const id = (event.payload?.relay_mac as string) || "?";
      fire(
        `relay-down-${event.ts}`,
        t("relayDisconnected", { id }),
        "warning",
      );
    }
  });
  useEffect(() => {
    if (lastTransient) onTransient(lastTransient);
  }, [lastTransient]);

  return null;
}

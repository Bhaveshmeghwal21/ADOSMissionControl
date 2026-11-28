"use client";

/**
 * @module ShellBridges
 * @description The headless connection layer every route needs to receive
 * data: auto-reconnect, the agent MAVLink session, the agent state bridges,
 * the node-presence bridges that write the node registry, the fleet
 * projector, and the demo engine. All of it renders null.
 *
 * Mounted once by CommandShell. A page opened in a fresh tab starts with
 * empty stores, so without these it would never see a vehicle.
 *
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import { useAutoReconnect } from "@/hooks/use-auto-reconnect";
import { useSettingsStore } from "@/stores/settings-store";
import { loadDemo } from "@/lib/demo/load";
import { DemoResidueSweep } from "./DemoResidueSweep";
import { StatusTextLogBridge } from "./StatusTextLogBridge";
import { AudioSettingsBridge } from "@/components/config/AudioSettingsBridge";
import { AgentMavlinkBridge } from "@/components/command/AgentMavlinkBridge";
import { AgentBridges } from "@/components/command/AgentBridges";
import { CloudDroneBridge } from "@/components/dashboard/CloudDroneBridge";
import { LocalDroneBridge } from "@/components/dashboard/LocalDroneBridge";
import { RelayedDroneBridge } from "@/components/dashboard/RelayedDroneBridge";
import { RelayedMavlinkBridge } from "@/components/dashboard/RelayedMavlinkBridge";

/**
 * Demo mode pulls in the whole `src/mock/` tree: the mock protocols, the iNav
 * mock and the parameter tables. `loadDemo` keeps it out of every production
 * chunk, and `next/dynamic` with `ssr: false` renders the provider only when
 * demo mode is on, so its chunk is fetched only then. The residue sweep that
 * must run when demo is OFF carries no mock imports.
 */
const DemoProvider = dynamic(
  () => loadDemo("provider").then((m) => m.DemoProvider),
  { ssr: false },
);

export function ShellBridges() {
  useAutoReconnect();
  const demoMode = useSettingsStore((s) => s.demoMode);
  const settingsHydrated = useSettingsStore((s) => s._hasHydrated);
  return (
    <>
      <DemoResidueSweep />
      {settingsHydrated && demoMode ? <DemoProvider /> : null}
      {/* Owns the FC link and persists across selection changes. */}
      <AgentMavlinkBridge />
      <AgentBridges />
      {/* Every drone's STATUSTEXT, kept whether or not the Logs rail is open. */}
      <StatusTextLogBridge />
      <AudioSettingsBridge />
      {/* The presence bridges WRITE the node registry (local + cloud
          presence, plus relayed presence for a WFB-linked drone reached
          through a directly-paired ground node); the fleet projection
          (`useFleetDrones`) reads the registry, so a node seen on any
          transport renders once and an FC-less node never shows fabricated
          telemetry. */}
      <CloudDroneBridge />
      <LocalDroneBridge />
      <RelayedDroneBridge />
      {/* Opens the actual MAVLink session for a relay-only drone against its
          ground station's republish endpoint. */}
      <RelayedMavlinkBridge />
    </>
  );
}

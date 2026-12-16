"use client";

/**
 * @module command/nodes-view/use-node-command-lane
 * @description Resolves the things every board row needs to work out its own
 * command reach, once for the whole board: the page origin (a browser fact
 * the pure reach resolver cannot read) and, in demo mode, the simulated
 * fleet's command handler. Handed down as one memoised options object so a
 * fleet of rows shares one stable memo key.
 *
 * @license GPL-3.0-only
 */

import { useMemo, useState } from "react";

import { isDemoMode } from "@/lib/utils";
import type {
  NodeCommandSinkOptions,
  SimulatedCommandDispatch,
} from "@/lib/nodes/command-sink";

/** The simulated fleet takes commands too. Loaded on demand so the mock never
 * reaches a production bundle. */
const simulateDemoCommand: SimulatedCommandDispatch = async (deviceId, cmd, args) => {
  const { applyDemoNodeCommand } = await import("@/mock/demo-node-commands");
  applyDemoNodeCommand(deviceId, cmd, args);
};

export function useNodeCommandLane(): NodeCommandSinkOptions {
  // The origin cannot change without a navigation, and reading it during the
  // first render would differ between the server and the client.
  //
  // DEMO-MODE BRANCH (gated on isDemoMode, real fleets unaffected): the hosted
  // demo runs on an HTTPS origin, which would block a plain-HTTP LAN agent and
  // resolve every seeded LAN node to "none". Treat the demo origin as non-HTTPS
  // so a demo LAN node resolves to `lan` regardless of where the demo is served
  // — the simulated agents have no real HTTP endpoint, so nothing is actually
  // dialed; this only lets the reach classification read the LAN path.
  const [originIsHttps] = useState(
    () =>
      !isDemoMode() &&
      typeof window !== "undefined" &&
      window.location.protocol === "https:",
  );
  const [simulate] = useState(() => (isDemoMode() ? simulateDemoCommand : null));

  return useMemo<NodeCommandSinkOptions>(
    () => ({ simulate, originIsHttps }),
    [simulate, originIsHttps],
  );
}

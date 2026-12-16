/**
 * @module mock/agent/remote-access
 * @description The demo node's Tailscale state. It starts connected and
 * published over HTTPS on an example tailnet, and the install / connect /
 * publish / logout actions move it between the states the Remote access page
 * renders, so every card state is reachable in demo mode.
 * @license GPL-3.0-only
 */

import type {
  TailscaleConnectResult,
  TailscaleStatus,
} from "@/lib/agent/agent-api.generated";

const DEMO_DNS_NAME = "drone-1.example-tailnet.ts.net";
const DEMO_TAILNET = "example-tailnet.ts.net";
const DEMO_URL = `https://${DEMO_DNS_NAME}`;

function connectedStatus(serveOn: boolean): TailscaleStatus {
  return {
    schema: 1,
    installed: true,
    version: "1.90.0",
    backend_state: "Running",
    auth_url: null,
    dns_name: DEMO_DNS_NAME,
    tailnet: DEMO_TAILNET,
    ips: ["100.64.0.1", "fd7a:115c:a1e0::10"],
    https_available: true,
    serve: serveOn
      ? { enabled: true, url: DEMO_URL, mode: "proxy-protocol" }
      : { enabled: false, url: null, mode: null },
    install_job: null,
    updated_at_ms: Date.now(),
  };
}

let state: TailscaleStatus = connectedStatus(true);

function snapshot(): TailscaleStatus {
  return { ...state, ips: [...state.ips], serve: { ...state.serve }, updated_at_ms: Date.now() };
}

export function getMockTailscaleStatus(): TailscaleStatus {
  return snapshot();
}

export function mockInstallTailscale(): TailscaleStatus {
  state = {
    ...state,
    installed: true,
    version: "1.90.0",
    backend_state: "NeedsLogin",
    install_job: { state: "done", log_tail: ["Installation complete."] },
  };
  return snapshot();
}

/** The demo approves the login at once, so connect lands on Running. */
export function mockConnectTailscale(): TailscaleConnectResult {
  state = connectedStatus(false);
  return { status: snapshot(), auth_url: null };
}

export function mockSetTailscaleHttps(enabled: boolean): TailscaleStatus {
  state = connectedStatus(enabled);
  return snapshot();
}

export function mockLogoutTailscale(): TailscaleStatus {
  state = {
    ...state,
    backend_state: "NeedsLogin",
    dns_name: null,
    tailnet: null,
    ips: [],
    https_available: false,
    serve: { enabled: false, url: null, mode: null },
  };
  return snapshot();
}

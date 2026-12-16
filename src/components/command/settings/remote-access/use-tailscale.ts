"use client";

/**
 * @module command/settings/remote-access/use-tailscale
 * @description The node's Tailscale state and actions, read and driven over the
 * connection attached to the node the page is rendered for. Polls the node's
 * own report so an install job, a login approved in another tab, or a publish
 * made from the node's screen shows up here without a reload.
 * @license GPL-3.0-only
 */

import { useCallback, useEffect, useState } from "react";
import type { TailscaleStatus } from "@/lib/agent/agent-api.generated";
import { AgentHttpError } from "@/lib/agent/agent-client/transport";
import { isTailnetHostname, isTailnetIpv4 } from "@/lib/agent/host-validation";
import { useNodeDirectAgent } from "../use-node-direct-agent";

/** Re-read cadence while idle, and while an install job or login is pending. */
const POLL_IDLE_MS = 10_000;
const POLL_BUSY_MS = 2_000;

export type TailscaleAction = "install" | "connect" | "https-on" | "https-off" | "logout";

/** A failed action as the card shows it: the agent's error code when it sent
 * one (`https_not_enabled_in_tailnet`, `not_installed`, …), else null. */
export interface TailscaleActionError {
  action: TailscaleAction;
  code: string | null;
}

export interface TailscaleController {
  /** False when no connection serves this node; nothing else is meaningful. */
  reachable: boolean;
  status: TailscaleStatus | null;
  /** Login link returned by the last Connect, until the node reports Running. */
  authUrl: string | null;
  busy: TailscaleAction | null;
  error: TailscaleActionError | null;
  /** Whether this browser reaches the node over its tailnet, so a logout or
   * unpublish would cut the operator's own connection. */
  viaTailnet: boolean;
  refresh: () => void;
  run: (action: TailscaleAction, authKey?: string) => Promise<void>;
}

function errorCode(err: unknown): string | null {
  if (!(err instanceof AgentHttpError)) return null;
  try {
    const body: unknown = JSON.parse(err.body);
    if (typeof body === "object" && body !== null && "error" in body) {
      const code: unknown = Reflect.get(body, "error");
      if (typeof code === "string") return code;
    }
  } catch {
    // Not JSON: no code to show.
  }
  return null;
}

/** True when `agentUrl` points at a tailnet name or a tailnet IPv4 address. */
export function isTailnetUrl(agentUrl: string | null | undefined): boolean {
  if (!agentUrl) return false;
  try {
    const host = new URL(agentUrl).hostname;
    return isTailnetHostname(host) || isTailnetIpv4(host);
  } catch {
    return false;
  }
}

export function useTailscale(nodeDeviceId: string | null): TailscaleController {
  const direct = useNodeDirectAgent(nodeDeviceId);
  const client = direct?.client ?? null;
  const [read, setRead] = useState<{ client: unknown; status: TailscaleStatus } | null>(null);
  const [authUrl, setAuthUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState<TailscaleAction | null>(null);
  const [error, setError] = useState<TailscaleActionError | null>(null);
  const [tick, setTick] = useState(0);

  const mine = read !== null && read.client === client ? read.status : null;
  const pending =
    mine?.install_job?.state === "running" ||
    (authUrl !== null && mine?.backend_state !== "Running");

  useEffect(() => {
    if (!client) return;
    let current = true;
    const load = () => {
      client
        .getTailscaleStatus()
        .then((status) => {
          if (current) setRead({ client, status });
        })
        .catch(() => {});
    };
    load();
    const timer = setInterval(load, pending ? POLL_BUSY_MS : POLL_IDLE_MS);
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, [client, pending, tick]);

  const run = useCallback(
    async (action: TailscaleAction, authKey?: string) => {
      if (!client) return;
      setBusy(action);
      setError(null);
      try {
        let status: TailscaleStatus;
        if (action === "install") {
          status = await client.installTailscale();
        } else if (action === "connect") {
          const res = await client.connectTailscale(authKey);
          status = res.status;
          setAuthUrl(res.auth_url);
        } else if (action === "https-on" || action === "https-off") {
          status = await client.setTailscaleHttps(action === "https-on");
        } else {
          status = await client.logoutTailscale();
          setAuthUrl(null);
        }
        setRead({ client, status });
      } catch (err) {
        setError({ action, code: errorCode(err) });
      } finally {
        setBusy(null);
      }
    },
    [client],
  );

  const refresh = useCallback(() => setTick((n) => n + 1), []);

  const liveAuthUrl =
    mine?.backend_state === "Running" ? null : (mine?.auth_url ?? authUrl);

  return {
    reachable: client !== null,
    status: mine,
    authUrl: liveAuthUrl,
    busy,
    error,
    viaTailnet: isTailnetUrl(direct?.agentUrl),
    refresh,
    run,
  };
}

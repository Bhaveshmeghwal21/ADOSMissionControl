/**
 * @module fc-setup/transport
 * @description The setup transport for a paired drone agent on the LAN:
 * pairing key (or dashboard session) on every request, a fresh `fc.setup`
 * ticket per stream dial. The shared client (`./client`, a byte copy of the
 * agent's) talks only to a `SetupTransport`; the demo engine is the other one.
 * @license GPL-3.0-only
 */

import { AgentHttpError } from "@/lib/agent/agent-client/transport";
import { gsRequest, type RequestContext } from "@/lib/api/ground-station/request";
import { ticketProtocols } from "@/lib/api/ground-station/ws-ticket";
import { mintWsTicket } from "@/lib/api/ground-station/ws-ticket-mint";
import { openReconnectingSocket } from "@/lib/net/reconnecting-socket";

import { FC_SETUP_SCOPE, SetupRequestError, fcSetupUrls, type SetupTransport } from "./client";
import { parseFrame } from "./parse";

function toSetupError(err: unknown): unknown {
  if (!(err instanceof AgentHttpError)) return err;
  let key: string | null = null;
  try {
    const body = JSON.parse(err.body) as { err?: unknown };
    if (typeof body.err === "string") key = body.err;
  } catch {
    // A non-JSON body (a proxy error page) carries no key.
  }
  return new SetupRequestError(err.status, key, err.message);
}

export function agentSetupTransport(ctx: RequestContext): SetupTransport {
  const call = async (path: string, init: RequestInit): Promise<unknown> => {
    try {
      return await gsRequest<unknown>(ctx, path, init);
    } catch (err) {
      throw toSetupError(err);
    }
  };
  return {
    get: (path, signal) => call(path, { method: "GET", signal }),
    post: (path, body) => call(path, { method: "POST", body: JSON.stringify(body ?? {}) }),
    openStream: (onFrame, onOpen) => {
      const url = fcSetupUrls.stream(new URL(ctx.baseUrl));
      return openReconnectingSocket<WebSocket>({
        open: async (signal) => new WebSocket(url, ticketProtocols(await mintWsTicket(ctx, FC_SETUP_SCOPE, signal))),
        // The server keeps alive once a second.
        livenessTimeoutMs: 5000,
        onOpen: () => onOpen?.(),
        onMessage: (data) => {
          const frame = typeof data === "string" ? parseFrame(data) : null;
          if (frame) onFrame(frame);
        },
      });
    },
  };
}

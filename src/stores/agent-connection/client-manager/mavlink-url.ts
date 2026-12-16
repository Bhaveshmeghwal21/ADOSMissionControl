/**
 * The agent's MAVLink WebSocket URL, derived from the URL the agent answered on.
 *
 * Only a real HTTP(S) agent has one. The demo connects to `mock://demo`, whose
 * hostname would otherwise yield `ws://demo:8765/` and a reconnect loop that
 * fills the console on every route.
 *
 * An `https:` base (a node published over Tailscale HTTPS) carries MAVLink on
 * the same origin at `/api/mavlink/ws`, so the page never needs a second port
 * or a plain-text socket. A plain `http:` base keeps the router's own port.
 *
 * @license GPL-3.0-only
 */
export function agentMavlinkWsUrl(agentUrl: string): string | null {
  try {
    const url = new URL(agentUrl);
    if (url.protocol === "https:") return `wss://${url.host}/api/mavlink/ws`;
    if (url.protocol !== "http:") return null;
    return `ws://${url.hostname}:8765/`;
  } catch {
    return null;
  }
}

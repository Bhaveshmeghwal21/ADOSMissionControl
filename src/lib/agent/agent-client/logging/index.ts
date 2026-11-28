/**
 * @module agent/agent-client/logging
 * @description The `LoggingService` domain module. Reads the durable
 * on-device log/telemetry/event/hardware store and surfaces it through a
 * single typed client. Every call goes through the agent's observability
 * proxy bridge:
 *
 *   <agent>/api/v2/observability/v1/...
 *
 * `<agent>` is `http://<host>:8080` on the LAN, or the ground station's
 * relay-proxy prefix for a relayed drone: the bridge lives on the agent's
 * `:8080` front, which is exactly what the relay forwards to.
 *
 * The store's own query port is not used: it serves no CORS headers, so a
 * browser (and the desktop app, which keeps web security on) can never read
 * its answers. A store that is not serving (404 / 502 / 503 / network error)
 * throws `LogdUnavailableError` (`logd unavailable: …`); `isLogStoreOff`
 * tells an agent that answered "store off" (the default: the store ships off
 * and the system journal is the log of record) from a node that did not
 * answer. Bad-request / auth / rate-limit responses (400 / 401 / 403 / 429)
 * surface as the real error. No agent route serves the journal, so there is
 * no fallback source: a store-off node is reported as such, never as an
 * empty log.
 *
 * The relay carries unary request/response only, so over it the live tail
 * is a 2 s poll of the same query and an export pages through the query.
 *
 * Every successful response is normalised to one envelope shape.
 * @license GPL-3.0-only
 */

export type { LogTail, LogTailHandlers } from "../log-tail";
export type * from "./types";
export { LoggingService } from "./service";
export { LogdUnavailableError, isLogStoreOff } from "./tiers";

/**
 * Tuned timeouts and STUN server inventory for the WebRTC client.
 *
 * Pinned constants live here so the helper module and tests can share the
 * same values without circular imports through the main client.
 *
 * @license GPL-3.0-only
 */

/**
 * A pending-timer handle, in either host environment.
 *
 * `setTimeout` returns `number` under `lib.dom` and a `Timeout` object under
 * Node's types, and this tree is checked against both. Named once here so a
 * consumer imports a type instead of restating the conditional at each
 * declaration site.
 */
export type TimerHandle = ReturnType<typeof setTimeout>;

/**
 * WHEP signalling timeouts. Loopback or RFC1918 destinations either
 * respond within a couple of seconds or will not respond at all.
 */
export const LAN_ICE_GATHER_TIMEOUT_MS = 3000;
export const LAN_ONTRACK_TIMEOUT_MS = 8000;

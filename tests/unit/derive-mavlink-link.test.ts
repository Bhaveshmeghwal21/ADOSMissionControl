/**
 * Unit tests for deriveMavlinkLink — the keystone helper that converts the
 * agent's (transport_open, mavlink_alive) into the alive / msp / silent / down
 * state the FC-link surfaces render. It encodes the "alive only on an explicit
 * fresh heartbeat" rule, so it carries the highest regression risk (it defines
 * what "FC Connected" means).
 *
 * @license GPL-3.0-only
 */

import { describe, expect, it } from "vitest";
import { deriveMavlinkLink } from "@/lib/agent/mavlink-link";

describe("deriveMavlinkLink", () => {
  it("no FC link fields reported → down, without gated truth", () => {
    const l = deriveMavlinkLink({});
    expect(l.state).toBe("down");
    expect(l.hasGatedTruth).toBe(false);
  });

  it("gated alive: transport_open + mavlink_alive → alive with age", () => {
    const l = deriveMavlinkLink({
      transport_open: true,
      mavlink_alive: true,
      heartbeat_age_s: 0.5,
    });
    expect(l.state).toBe("alive");
    expect(l.hasGatedTruth).toBe(true);
    expect(l.heartbeatAgeS).toBe(0.5);
  });

  it("gated silent: transport_open + !mavlink_alive → silent", () => {
    const l = deriveMavlinkLink({
      transport_open: true,
      mavlink_alive: false,
    });
    expect(l.state).toBe("silent");
    expect(l.hasGatedTruth).toBe(true);
  });

  it("gated msp: an identified MSP FC + transport_open + !mavlink_alive → msp (not silent)", () => {
    for (const variant of ["betaflight", "inav"]) {
      const l = deriveMavlinkLink({
        transport_open: true,
        mavlink_alive: false,
        fc_variant: variant,
      });
      expect(l.state).toBe("msp");
      expect(l.fcVariant).toBe(variant);
    }
  });

  it("mavlink_alive wins over the MSP variant (a live MAVLink link stays alive)", () => {
    const l = deriveMavlinkLink({
      transport_open: true,
      mavlink_alive: true,
      fc_variant: "betaflight",
    });
    expect(l.state).toBe("alive");
  });

  it("a non-MSP variant + transport_open + !alive stays silent (no false msp)", () => {
    const l = deriveMavlinkLink({
      transport_open: true,
      mavlink_alive: false,
      fc_variant: "ardupilot",
    });
    expect(l.state).toBe("silent");
  });

  it("gated down: transport closed → down", () => {
    expect(
      deriveMavlinkLink({
        transport_open: false,
        mavlink_alive: false,
      }).state,
    ).toBe("down");
  });

  it("never infers alive from a stale port-open (mavlink_alive must be explicit)", () => {
    // transport open, no mavlink_alive flag at all → silent, not alive.
    const l = deriveMavlinkLink({ transport_open: true });
    expect(l.mavlinkAlive).toBe(false);
    expect(l.state).toBe("silent");
  });

  it("null / undefined status → down", () => {
    expect(deriveMavlinkLink(null).state).toBe("down");
    expect(deriveMavlinkLink(undefined).state).toBe("down");
  });
});

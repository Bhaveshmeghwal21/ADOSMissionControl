/**
 * @license GPL-3.0-only
 */

import { describe, expect, it, vi } from "vitest";
import { parseNodeProfile } from "@/lib/nodes/node-profile";
import { deriveProfile } from "../derivers";

describe("deriveProfile", () => {
  it("reads every profile an agent can run, in either ground-station spelling", () => {
    expect(deriveProfile({ profile: "drone" })).toBe("drone");
    expect(deriveProfile({ profile: "ground-station" })).toBe("ground-station");
    expect(deriveProfile({ profile: "ground_station" })).toBe("ground-station");
    expect(deriveProfile({ profile: "workstation" })).toBe("workstation");
    expect(deriveProfile({ profile: "compute" })).toBe("compute");
    expect(deriveProfile({ profile: "visor" })).toBe("visor");
    expect(deriveProfile({ node_profile: "visor" })).toBe("visor");
  });

  it("returns undefined for a payload without a profile so the store keeps the prior one", () => {
    expect(deriveProfile({})).toBeUndefined();
    expect(deriveProfile({ profile: null })).toBeUndefined();
  });

  it("keeps a profile it does not know as unknown instead of clamping it to drone", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(deriveProfile({ profile: "satellite" })).toBe("unknown");
    expect(deriveProfile({ profile: "satellite" })).toBe("unknown");
    // Warned once per unknown value, not at heartbeat rate.
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});

describe("parseNodeProfile", () => {
  it("reads a profile not reported yet as unknown, never as a drone", () => {
    expect(parseNodeProfile(undefined)).toBe("unknown");
    expect(parseNodeProfile(null)).toBe("unknown");
    expect(parseNodeProfile("")).toBe("unknown");
  });
});

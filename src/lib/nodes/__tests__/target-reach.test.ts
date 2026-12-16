/**
 * @module nodes/__tests__/target-reach
 * @description The target-scheme reach rules: which base a connect tries in
 * which order, when a secure page may reach a plain-HTTP node, and the
 * MAVLink socket URL an https base gets.
 * @license GPL-3.0-only
 */

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  connectionCandidates,
  nodeFetchInit,
  targetRoute,
  viaSameOriginProxy,
} from "../target-reach";
import { agentMavlinkWsUrl } from "@/stores/agent-connection/client-manager/mavlink-url";

const TAILNET = "https://drone-1.example-tailnet.ts.net";
const LAN = "http://192.168.1.50:8080";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("agentMavlinkWsUrl", () => {
  it("carries MAVLink on the same origin for an https base", () => {
    expect(agentMavlinkWsUrl(TAILNET)).toBe("wss://drone-1.example-tailnet.ts.net/api/mavlink/ws");
    expect(agentMavlinkWsUrl("https://drone-1.example-tailnet.ts.net:8443")).toBe(
      "wss://drone-1.example-tailnet.ts.net:8443/api/mavlink/ws",
    );
  });

  it("keeps the router port for a plain http base", () => {
    expect(agentMavlinkWsUrl(LAN)).toBe("ws://192.168.1.50:8765/");
  });
});

describe("connectionCandidates", () => {
  it("tries only https bases on a secure page", () => {
    expect(
      connectionCandidates({ hostname: LAN, tailnetUrl: TAILNET }, { pageSecure: true, lna: false }),
    ).toEqual([TAILNET]);
    expect(connectionCandidates({ hostname: LAN }, { pageSecure: true, lna: false })).toEqual([]);
  });

  it("tries the LAN host first, then the tailnet URL, on a plain page", () => {
    expect(
      connectionCandidates({ hostname: LAN, tailnetUrl: TAILNET }, { pageSecure: false }),
    ).toEqual([LAN, TAILNET]);
  });

  it("adds a Local Network Access LAN host after the tailnet URL on a secure page", () => {
    expect(
      connectionCandidates({ hostname: LAN, tailnetUrl: TAILNET }, { pageSecure: true, lna: true }),
    ).toEqual([TAILNET, LAN]);
  });
});

describe("targetRoute on a secure page", () => {
  const secure = (lna: boolean) => ({ pageSecure: true, lna });

  it("always reaches an https target", () => {
    expect(targetRoute(TAILNET, secure(false))).toBe("direct");
  });

  it("allows private IPv4 and .local plain-HTTP targets in a Local Network Access browser", () => {
    expect(targetRoute(LAN, secure(true))).toBe("direct");
    expect(targetRoute("http://10.0.0.7:8080", secure(true))).toBe("direct");
    expect(targetRoute("http://drone-1.local:8080", secure(true))).toBe("direct");
  });

  it("refuses plain-HTTP targets without Local Network Access", () => {
    expect(targetRoute(LAN, secure(false))).toBe("blocked");
    expect(targetRoute("http://drone-1.local:8080", secure(false))).toBe("blocked");
  });

  it("refuses a plain-HTTP target that is not a private IPv4 or .local name", () => {
    expect(targetRoute("http://100.64.0.1:8080", secure(true))).toBe("blocked");
    expect(targetRoute("http://drone.example.com:8080", secure(true))).toBe("blocked");
  });

  it("keeps loopback reachable", () => {
    expect(targetRoute("http://127.0.0.1:8080", secure(false))).toBe("direct");
  });

  it("leaves plain-HTTP targets to the LAN path on a plain page", () => {
    expect(targetRoute(LAN, { pageSecure: false })).toBe("lan");
  });
});

describe("live page decisions", () => {
  function securePage(lna: boolean) {
    vi.stubGlobal("window", { location: { protocol: "https:" } });
    class FakeRequest {}
    if (lna) Object.defineProperty(FakeRequest.prototype, "targetAddressSpace", { value: "" });
    vi.stubGlobal("Request", FakeRequest);
  }

  it("declares the local address space for a LAN target from a secure page", () => {
    securePage(true);
    expect(nodeFetchInit(`${LAN}/api/status`).targetAddressSpace).toBe("local");
    expect(nodeFetchInit(`${TAILNET}/api/status`).targetAddressSpace).toBeUndefined();
    expect(viaSameOriginProxy(LAN)).toBe(false);
  });

  it("sends an unreachable LAN target to the same-origin proxy, never an https one", () => {
    securePage(false);
    expect(nodeFetchInit(`${LAN}/api/status`).targetAddressSpace).toBeUndefined();
    expect(viaSameOriginProxy(LAN)).toBe(true);
    expect(viaSameOriginProxy(TAILNET)).toBe(false);
  });
});


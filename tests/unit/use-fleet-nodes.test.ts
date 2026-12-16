/**
 * Verifies the useFleetNodes merge + dedup logic. Local-paired nodes
 * shadow demo roster entries with the same deviceId, profile + role pass
 * through unchanged, and the merged list sorts by pairedAt ascending.
 *
 * Tests the pure `mergeFleetNodes` function — the hook itself just
 * subscribes to two Zustand stores and forwards the inputs.
 *
 * @license GPL-3.0-only
 */

import { describe, it, expect } from "vitest";
import { mergeFleetNodes } from "@/hooks/use-fleet-nodes";
import type { DemoFleetAgent } from "@/stores/demo-fleet-store";
import type { LocalNode } from "@/stores/local-nodes-store";

function demoAgent(overrides: Partial<DemoFleetAgent>): DemoFleetAgent {
  return {
    deviceId: "default",
    name: "Default",
    pairedAt: 0,
    ...overrides,
  };
}

function localNode(overrides: Partial<LocalNode>): LocalNode {
  return {
    deviceId: "default",
    name: "Default",
    hostname: "http://default.local:8080",
    apiKey: "k",
    profile: "drone",
    pairedAt: 0,
    ...overrides,
  };
}

describe("mergeFleetNodes", () => {
  it("returns empty when both inputs are empty", () => {
    expect(mergeFleetNodes([], [])).toEqual([]);
  });

  it("renders demo-only entries with unknown profile when none is reported", () => {
    const out = mergeFleetNodes(
      [demoAgent({ deviceId: "alpha", name: "Alpha", pairedAt: 100 })],
      [],
    );
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({
      deviceId: "alpha",
      isLocal: false,
      profile: "unknown",
    });
  });

  it("propagates demo profile + role", () => {
    const out = mergeFleetNodes(
      [
        demoAgent({
          deviceId: "gs1",
          name: "GS1",
          pairedAt: 100,
          profile: "ground-station",
          role: "relay",
        }),
      ],
      [],
    );
    expect(out[0].profile).toBe("ground-station");
    expect(out[0].role).toBe("relay");
  });

  it("renders local-only entries with isLocal=true and the canonical node: id", () => {
    const out = mergeFleetNodes(
      [],
      [localNode({ deviceId: "beta", name: "Beta", pairedAt: 200 })],
    );
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({
      deviceId: "beta",
      isLocal: true,
    });
  });

  it("locally-paired nodes shadow demo entries with the same deviceId", () => {
    const out = mergeFleetNodes(
      [
        demoAgent({
          deviceId: "gamma",
          name: "Gamma demo",
          pairedAt: 100,
        }),
      ],
      [
        localNode({
          deviceId: "gamma",
          name: "Gamma local",
          apiKey: "local_key",
          hostname: "http://gamma.local:8080",
          pairedAt: 200,
        }),
      ],
    );
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({
      isLocal: true,
      apiKey: "local_key",
      name: "Gamma local",
    });
  });

  it("sorts the merged list by pairedAt ascending", () => {
    const out = mergeFleetNodes(
      [
        demoAgent({
          deviceId: "c-late",
          name: "C late",
          pairedAt: 300,
        }),
      ],
      [
        localNode({
          deviceId: "l-early",
          name: "L early",
          hostname: "http://l.local:8080",
          apiKey: "lk",
          profile: "drone",
          pairedAt: 100,
        }),
        localNode({
          deviceId: "l-mid",
          name: "L mid",
          hostname: "http://m.local:8080",
          apiKey: "mk",
          profile: "ground-station",
          role: "direct",
          pairedAt: 200,
        }),
      ],
    );
    expect(out.map((n) => n.deviceId)).toEqual(["l-early", "l-mid", "c-late"]);
  });

  it("local-node profile + role survive adaptLocal unchanged", () => {
    const out = mergeFleetNodes(
      [],
      [
        localNode({
          deviceId: "rx",
          name: "Receiver one",
          hostname: "http://rx.local:8080",
          apiKey: "rxk",
          profile: "ground-station",
          role: "receiver",
          pairedAt: 50,
        }),
      ],
    );
    expect(out[0].profile).toBe("ground-station");
    expect(out[0].role).toBe("receiver");
  });

  it("demo entry without a reported profile reads unknown, not drone", () => {
    const out = mergeFleetNodes(
      [
        demoAgent({
          deviceId: "unreported",
          name: "Unreported",
          pairedAt: 100,
        }),
      ],
      [],
    );
    expect(out[0].profile).toBe("unknown");
  });
});

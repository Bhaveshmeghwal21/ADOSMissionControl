/**
 * @module PluginInstallDialogTest
 * @description Covers the install transport: target resolution, the
 * agent upload happy path, and how each failure is classified.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

// Stub the persisted Zustand stores BEFORE importing the resolver so we
// don't drag the `persist` middleware (and its localStorage dependency)
// into the test environment.
vi.mock("@/stores/local-nodes-store", () => {
  const state = { nodes: [] as Array<Record<string, unknown>> };
  return {
    useLocalNodesStore: {
      getState: () => state,
      setState: (patch: Partial<typeof state>) => Object.assign(state, patch),
    },
    useLiveBaseStore: { getState: () => ({ base: {} }) },
  };
});

import {
  installLanDirect,
  LanDirectError,
} from "@/components/plugins/transports/lan-direct";
import { resolveLanTarget } from "@/components/plugins/transports/resolve-lan-url";
import { parseManifestYaml } from "@/lib/plugins/manifest/manifest-parse";
import { useLocalNodesStore } from "@/stores/local-nodes-store";

const ORIGINAL_FETCH = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = ORIGINAL_FETCH;
  vi.useRealTimers();
  useLocalNodesStore.setState({ nodes: [] });
});

function fakeFile(name = "foo.adosplug", size = 256): File {
  return new File([new Uint8Array(size)], name, {
    type: "application/zip",
  });
}

function fakeManifest() {
  return {
    pluginId: "com.example.basic",
    version: "0.1.0",
    name: "Basic",
    risk: "low" as const,
    halves: ["agent"] as const,
    permissions: [{ id: "telemetry.subscribe", required: true }],
    trustSignals: ["signed" as const],
    signatureState: "verified" as const,
    signerId: "altnautica-2026-A",
  };
}

function ctx(deviceId = "drone-1"): {
  file: File;
  manifest: ReturnType<typeof fakeManifest>;
  grantedPermissions: ReadonlyArray<string>;
  deviceId: string;
  deviceName: string;
} {
  return {
    file: fakeFile(),
    manifest: fakeManifest(),
    grantedPermissions: ["telemetry.subscribe"],
    deviceId,
    deviceName: "Drone 1",
  };
}

describe("resolveLanTarget", () => {
  it("returns null on HTTPS origins", () => {
    Object.defineProperty(window, "location", {
      value: { protocol: "https:" },
      writable: true,
    });
    useLocalNodesStore.setState({
      nodes: [
        {
          deviceId: "drone-1",
          name: "Drone 1",
          hostname: "http://drone-1.local:8080",
          apiKey: "k1",
        } as never,
      ],
    });
    expect(resolveLanTarget("drone-1")).toBeNull();
  });

  it("returns the local-node URL on HTTP origins", () => {
    Object.defineProperty(window, "location", {
      value: { protocol: "http:" },
      writable: true,
    });
    useLocalNodesStore.setState({
      nodes: [
        {
          deviceId: "drone-1",
          name: "Drone 1",
          hostname: "http://drone-1.local:8080",
          apiKey: "k1",
        } as never,
      ],
    });
    expect(resolveLanTarget("drone-1")).toEqual({
      url: "http://drone-1.local:8080",
      apiKey: "k1",
    });
  });
});

describe("installLanDirect", () => {
  beforeEach(() => {
    Object.defineProperty(window, "location", {
      value: { protocol: "http:" },
      writable: true,
    });
  });

  // The agent's multipart route (plugins.py install_plugin) reads job_id and
  // a comma-separated requested_permissions from the query string, answers
  // {ok, plugin_id, granted, ...} once the install is over, and leaves the
  // plugin "installed" until POST /api/plugins/{id}/enable.
  function agentStub(opts: { granted: string[]; enableStatus?: number }) {
    const calls: { url: string; init?: RequestInit }[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, init });
      if (url.includes("/api/plugins/install")) {
        return new Response(
          JSON.stringify({ ok: true, plugin_id: "com.example.hello", granted: opts.granted, job_id: "job-xyz" }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ ok: true }), { status: opts.enableStatus ?? 200 });
    }) as typeof fetch;
    return calls;
  }

  it("sends the job id and permissions where the agent reads them, then enables the plugin", async () => {
    const calls = agentStub({ granted: ["telemetry.subscribe"] });
    const deadlines: number[] = [];
    const realTimeout = AbortSignal.timeout.bind(AbortSignal);
    const spy = vi.spyOn(AbortSignal, "timeout").mockImplementation((ms: number) => {
      deadlines.push(ms);
      return realTimeout(ms);
    });

    const result = await installLanDirect({
      ...ctx(),
      agentUrl: "http://drone.local:8080",
      pairingKey: "k1",
      jobId: "job-xyz",
    });

    const install = new URL(calls[0]!.url);
    expect(install.pathname).toBe("/api/plugins/install");
    expect(install.searchParams.get("job_id")).toBe("job-xyz");
    expect(install.searchParams.get("requested_permissions")).toBe("telemetry.subscribe");
    expect(new Headers(calls[0]!.init?.headers).get("X-ADOS-Key")).toBe("k1");
    expect(calls[1]!.url).toBe("http://drone.local:8080/api/plugins/com.example.hello/enable");
    expect(calls[1]!.init?.method).toBe("POST");
    expect(result).toMatchObject({ jobId: "job-xyz", enabledOnAgent: true });
    expect(result.notice).toBeUndefined();
    // The route answers only after the agent's 300 s wheel install.
    expect(deadlines[0]).toBeGreaterThan(300_000);
    spy.mockRestore();
  });

  it("reports permissions the drone did not grant and an enable it refused", async () => {
    agentStub({ granted: [], enableStatus: 500 });

    const result = await installLanDirect({
      ...ctx(),
      agentUrl: "http://drone.local:8080",
      pairingKey: "k1",
      jobId: "job-xyz",
    });

    expect(result.enabledOnAgent).toBe(false);
    expect(result.notice).toMatch(/did not grant: telemetry\.subscribe/);
    expect(result.notice).toMatch(/did not enable it/);
  });

  it("reads a timeout as an unknown outcome", async () => {
    globalThis.fetch = (async () => {
      throw new DOMException("The operation timed out.", "TimeoutError");
    }) as typeof fetch;

    const err = await installLanDirect({
      ...ctx(),
      agentUrl: "http://drone.local:8080",
      pairingKey: "k1",
      jobId: "x",
    }).catch((e: unknown) => e);

    expect(err).toBeInstanceOf(LanDirectError);
    expect((err as LanDirectError).cause).toBe("timeout");
    expect((err as LanDirectError).message).toMatch(/may still be running/);
  });

  it("rejects without a pairing key", async () => {
    await expect(
      installLanDirect({
        ...ctx(),
        agentUrl: "http://drone.local:8080",
        pairingKey: "",
        jobId: "x",
      }),
    ).rejects.toBeInstanceOf(LanDirectError);
  });

  it("translates network errors into a network LanDirectError", async () => {
    globalThis.fetch = (async () => {
      throw new TypeError("Failed to fetch");
    }) as typeof fetch;

    try {
      await installLanDirect({
        ...ctx(),
        agentUrl: "http://drone.local:8080",
        pairingKey: "k1",
        jobId: "x",
      });
      expect.fail("Should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(LanDirectError);
      expect((err as LanDirectError).cause).toBe("network");
    }
  });

  it("classifies 5xx and 4xx answers by cause", async () => {
    globalThis.fetch = (async () =>
      new Response("nope", { status: 503 })) as typeof fetch;
    try {
      await installLanDirect({
        ...ctx(),
        agentUrl: "http://drone.local:8080",
        pairingKey: "k1",
        jobId: "x",
      });
    } catch (err) {
      expect((err as LanDirectError).cause).toBe("server-5xx");
    }

    globalThis.fetch = (async () =>
      new Response("bad signature", { status: 400 })) as typeof fetch;
    try {
      await installLanDirect({
        ...ctx(),
        agentUrl: "http://drone.local:8080",
        pairingKey: "k1",
        jobId: "x",
      });
    } catch (err) {
      expect((err as LanDirectError).cause).toBe("server-4xx");
    }
  });
});

describe("manifest parser", () => {
  it("parses top-level scalars and the permissions list", () => {
    const parsed = parseManifestYaml(`
id: com.example.basic
version: "0.2.0"
name: Basic
risk: medium
halves: [agent, gcs]
permissions:
  - id: telemetry.subscribe
    required: true
  - id: event.publish
`);
    expect(parsed.pluginId).toBe("com.example.basic");
    expect(parsed.version).toBe("0.2.0");
    expect(parsed.halves).toEqual(["agent", "gcs"]);
    expect(parsed.permissions).toEqual([
      { id: "telemetry.subscribe", required: true },
      // Entries without an explicit `required:` field default to
      // required:true, matching the agent's PermissionRef.required
      // Pydantic default. The legacy hand-rolled parser defaulted to
      // false here; the yaml-library rewrite aligns with the agent.
      { id: "event.publish", required: true },
    ]);
  });
});

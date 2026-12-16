// @vitest-environment node
/**
 * The AI PID analysis route checks the model's suggestions against the
 * safety ranges and the vehicle values sent with the request before
 * returning them, and serves only callers on the operator's own network.
 *
 * @license GPL-3.0-only
 */

import { describe, it, expect, beforeEach, afterEach, vi, type Mock } from "vitest";
import { NextRequest } from "next/server";

import { POST } from "@/app/api/pid-analysis/route";

function postJson(body: unknown, origin = "http://localhost:4000"): NextRequest {
  return new NextRequest(`${origin}/api/pid-analysis`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function modelReply(content: unknown): Response {
  return new Response(
    JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) } }] }),
    { status: 200 },
  );
}

const request = {
  vehicleType: "copter",
  currentParams: { ATC_RAT_RLL_P: 0.135, ATC_RAT_RLL_D: 0.004 },
  analysisMetrics: {
    tuneScore: 60,
    fftPeaks: [],
    stepResponse: [],
    tracking: [],
    motorImbalance: 0,
    vibrationLevel: "low",
    issues: [],
  },
};

describe("POST /api/pid-analysis", () => {
  let fetchMock: Mock;

  beforeEach(() => {
    vi.stubEnv("GROQ_API_KEY", "test-key");
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("drops unknown params and limits unsafe values", async () => {
    fetchMock.mockResolvedValueOnce(
      modelReply({
        recommendations: [
          {
            id: "rec-1",
            title: "Roll",
            explanation: "",
            priority: "important",
            confidence: 90,
            parameters: [
              { param: "ATC_RAT_RLL_P", currentValue: 0.5, suggestedValue: 1.35, delta: 0.85 },
              { param: "ATC_RAT_RLL_D", currentValue: 0.004, suggestedValue: 0.003, delta: -0.001 },
            ],
          },
          {
            id: "rec-2",
            title: "Disable checks",
            explanation: "",
            priority: "critical",
            confidence: 95,
            parameters: [{ param: "ARMING_CHECK", currentValue: 1, suggestedValue: 0, delta: -1 }],
          },
        ],
        summary: "ok",
      }),
    );

    const res = await POST(postJson(request));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.recommendations).toHaveLength(1);
    expect(body.recommendations[0].id).toBe("rec-1");
    expect(body.recommendations[0].parameters).toEqual([
      { param: "ATC_RAT_RLL_P", currentValue: 0.135, suggestedValue: 0.185, delta: expect.closeTo(0.05) },
      { param: "ATC_RAT_RLL_D", currentValue: 0.004, suggestedValue: 0.003, delta: expect.closeTo(-0.001) },
    ]);
  });

  it("rejects a request without a known vehicle type", async () => {
    const res = await POST(postJson({ ...request, vehicleType: "boat" }));
    expect(res.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses a caller reaching it under a public name", async () => {
    const res = await POST(postJson(request, "https://gcs.example.com"));
    expect(res.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses every call when local routes are switched off", async () => {
    vi.stubEnv("ADOS_LOCAL_ROUTES", "off");
    const res = await POST(postJson(request));
    expect(res.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

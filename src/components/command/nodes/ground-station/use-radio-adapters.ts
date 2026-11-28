"use client";

/**
 * @module ground-station/use-radio-adapters
 * @description Polls `GET /api/v1/radio/adapters` for one node (every agent
 * serves it, answering `present: false` when it has no per-adapter view). Each
 * answer is tagged with the origin it came from, so a late answer for another
 * node is never returned.
 * @license GPL-3.0-only
 */

import { useState } from "react";
import type { RadioAdaptersResponse } from "@/lib/api/ground-station-api";
import { useGroundStationPoll } from "./use-gs-poll";

const ADAPTERS_POLL_MS = 2000;

/** The origin a client built from `agentUrl` targets (trailing slashes off). */
const originOf = (agentUrl: string) => agentUrl.replace(/\/+$/, "");

export function useRadioAdapters(
  agentUrl: string | null,
  apiKey: string | null,
): RadioAdaptersResponse | null {
  const [read, setRead] = useState<{ from: string; data: RadioAdaptersResponse } | null>(null);

  useGroundStationPoll(agentUrl, apiKey, ADAPTERS_POLL_MS, async (api) => {
    const data = await api.getRadioAdapters();
    setRead({ from: api.baseUrl, data });
  });

  return read !== null && agentUrl !== null && read.from === originOf(agentUrl) ? read.data : null;
}

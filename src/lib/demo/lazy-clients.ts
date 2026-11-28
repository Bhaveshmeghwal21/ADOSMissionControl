/**
 * @module lib/demo/lazy-clients
 * @description Synchronous handles on the demo's agent-side clients. Callers
 * resolve a client while rendering, so these return at once and load the demo
 * implementation behind the first call (see {@link loadDemo}).
 * @license GPL-3.0-only
 */

import type { SetupTransport } from "@/lib/fc-setup/client";
import type { VisionClient } from "@/lib/agent/vision-client/types";
import { loadDemo } from "./load";

/** The demo aircraft-setup transport for a device. */
export function demoSetupTransport(deviceId: string): SetupTransport {
  const transport = () => loadDemo("fcSetup").then((m) => m.demoSetupTransport(deviceId));
  return {
    get: async (path, signal) => (await transport()).get(path, signal),
    post: async (path, body) => (await transport()).post(path, body),
    openStream: (onFrame, onOpen, onUp) => {
      let stop: (() => void) | null = null;
      let stopped = false;
      void transport().then((t) => {
        if (!stopped) stop = t.openStream(onFrame, onOpen, onUp);
      });
      return () => {
        stopped = true;
        stop?.();
      };
    },
  };
}

/** The demo vision model client (one in-memory model store per session). */
export function demoVisionClient(): VisionClient {
  const client = () => loadDemo("visionClient").then((m) => m.demoVisionClient());
  return {
    listModels: async () => (await client()).listModels(),
    download: async (modelId) => (await client()).download(modelId),
    modelStatus: async (modelId) => (await client()).modelStatus(modelId),
    setActiveDetector: async (modelId) => (await client()).setActiveDetector(modelId),
    uploadModel: async (file, meta) => (await client()).uploadModel(file, meta),
    getEngineStatus: async () => (await client()).getEngineStatus(),
  };
}

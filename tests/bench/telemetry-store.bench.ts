import { bench, describe } from "vitest";
import { useTelemetryStore } from "@/stores/telemetry-store";
import type { AttitudeData } from "@/lib/types";

const attitude = (t: number): AttitudeData => ({
  timestamp: t,
  roll: 0.1,
  pitch: 0.2,
  yaw: 1.5,
  rollSpeed: 0,
  pitchSpeed: 0,
  yawSpeed: 0,
});

describe("Telemetry store", () => {
  bench("pushAttitude 1000 samples", () => {
    const s = useTelemetryStore.getState();
    for (let i = 0; i < 1000; i++) s.pushAttitude(attitude(i));
  });

  bench("per-drone writer: 1000 attitude to a background drone", () => {
    const writer = useTelemetryStore.getState().addDrone("bench-background");
    for (let i = 0; i < 1000; i++) writer.push("attitude", attitude(i));
  });
});

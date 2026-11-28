/**
 * Demo vehicles reach the stores the way a real one does: their frames go
 * out on the protocol callbacks and the drone-manager bridge writes them to
 * each drone's own telemetry record. The store shows the selected drone's
 * record, so a demo drone in the background never paints over the one being
 * watched.
 *
 * @license GPL-3.0-only
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { MockProtocol } from "@/mock/mock-protocol";
import { INavMockProtocol } from "@/mock/inav-mock-protocol";
import { emitSelectedDroneTelemetry } from "@/mock/engine-telemetry";
import { bridgeTelemetry } from "@/stores/drone-manager-bridge";
import { useDroneManager } from "@/stores/drone-manager";
import { useTelemetryStore } from "@/stores/telemetry-store";

const bridges: (() => void)[][] = [];

afterEach(() => {
  vi.useRealTimers();
  for (const unsubs of bridges.splice(0)) for (const u of unsubs) u();
  for (const id of ["demo-a", "demo-b"]) useTelemetryStore.getState().removeDrone(id);
  useDroneManager.getState().selectDrone(null);
  useDroneManager.setState({ drones: new Map() });
});

function bridged<P extends MockProtocol | INavMockProtocol>(id: string, protocol: P): P {
  bridges.push(bridgeTelemetry(id, id, protocol));
  return protocol;
}

/** One engine tick's frames for a vehicle flying at `lat`. */
function flyTick(protocol: MockProtocol, lat: number) {
  const now = Date.now();
  emitSelectedDroneTelemetry({
    tickCount: 3,
    protocol,
    droneUpdate: {
      position: { timestamp: now, lat, lon: 77.6, alt: 960, relativeAlt: 40, heading: 90, groundSpeed: 8 },
      battery: { timestamp: now, voltage: 22, current: 12, remaining: 81 },
      gps: { timestamp: now, fixType: 3, satellites: 15, hdop: 0.9, lat, lon: 77.6, alt: 960 },
    },
    pos: { lat, lon: 77.6, alt: 40, heading: 90 },
    roll: 4, pitch: -2, headingDelta: 1, battery: 81, speed: 8, climbRate: 0,
    pathIndex: 0, currentWaypointIdx: 0, pathProgress: 0.5, segmentDistances: [100],
    statusMessageTick: 0, rcChannels: Array(16).fill(1500),
  });
}

describe("demo telemetry through the drone-manager bridge", () => {
  it("lands each demo drone's flight frames in its own record", () => {
    const a = bridged("demo-a", new MockProtocol("ardupilot-copter"));
    const b = bridged("demo-b", new MockProtocol("ardupilot-copter"));
    useDroneManager.getState().selectDrone("demo-b");

    flyTick(a, 12.91);
    expect(useTelemetryStore.getState().position.latest()).toBeUndefined();

    flyTick(b, 12.95);
    const shown = useTelemetryStore.getState();
    expect(shown.position.latest()?.lat).toBe(12.95);
    expect(shown.battery.latest()?.remaining).toBe(81);
    expect(shown.gps.latest()?.satellites).toBe(15);
    expect(shown.attitude.latest()?.roll).toBe(4);
    expect(shown.rc.latest()?.channels).toHaveLength(16);
    expect(useTelemetryStore.getState().byDrone.get("demo-a")?.rings.position.latest()?.lat).toBe(12.91);
  });

  it("routes the iNav mock's arming flags, nav status and traffic through the bridge", async () => {
    vi.useFakeTimers();
    const a = bridged("demo-a", new INavMockProtocol({ vehicleClass: "plane" }));
    const b = bridged("demo-b", new INavMockProtocol({ vehicleClass: "plane" }));
    useDroneManager.getState().selectDrone("demo-b");
    await b.arm();

    a.startMockTelemetryTick();
    vi.advanceTimersByTime(100);
    expect(useTelemetryStore.getState().armingFlags).toBeNull();
    expect(useTelemetryStore.getState().adsbVehicles).toEqual([]);

    b.startMockTelemetryTick();
    vi.advanceTimersByTime(100);
    const shown = useTelemetryStore.getState();
    // Armed: ARMED | WAS_EVER_ARMED, and no blockers.
    expect(shown.armingFlags).toBe(0x0c);
    expect(shown.navMode).not.toBeNull();
    expect(shown.adsbVehicles.map((v) => v.callsign)).toEqual(["DEMO01"]);
    // The disarmed drone's own record holds its own word.
    expect(useTelemetryStore.getState().byDrone.get("demo-a")?.status.armingFlags).not.toBe(0x0c);

    a.stopMockTelemetryTick();
    b.stopMockTelemetryTick();
  });
});

/**
 * @license GPL-3.0-only
 *
 * Telemetry is kept per drone. With two drones connected, every frame lands in
 * its own drone's record whatever the selection, and switching the selection
 * shows the newly selected drone's own last readings at once: no reset, no
 * wait for its next frame, and nothing from the other drone.
 */

import { afterEach, describe, expect, it } from "vitest";

import type { DroneProtocol } from "@/lib/protocol/types";
import type { AttitudeData } from "@/lib/types";
import { bridgeTelemetry } from "../drone-manager-bridge";
import { useDroneManager } from "../drone-manager";
import { useDroneStore } from "../drone-store";
import { useNodeRegistryStore } from "../node-registry";
import { useTelemetryStore } from "../telemetry-store";

type Listener = (...args: unknown[]) => void;

/**
 * A connected drone: a protocol whose every `on*` subscription is recorded,
 * bridged exactly as the drone manager bridges a real session.
 */
function connect(id: string) {
  const listeners = new Map<string, Listener[]>();
  const protocol = new Proxy(
    {},
    {
      get: (_target, key) =>
        typeof key === "string" && key.startsWith("on")
          ? (cb: Listener) => {
              listeners.set(key, [...(listeners.get(key) ?? []), cb]);
              return () => {};
            }
          : undefined,
    },
  ) as DroneProtocol;
  const unsubs = bridgeTelemetry(id, id, protocol);
  const emit = (event: string, ...args: unknown[]) =>
    listeners.get(event)?.forEach((cb) => cb(...args));
  return { unsubs, emit };
}

const attitude = (roll: number): AttitudeData => ({
  timestamp: Date.now(),
  roll,
  pitch: 0,
  yaw: 0,
  rollSpeed: 0,
  pitchSpeed: 0,
  yawSpeed: 0,
});

const shownRoll = () => useTelemetryStore.getState().attitude.latest()?.roll;
const select = (id: string | null) => useDroneManager.getState().selectDrone(id);

const sessions: (() => void)[][] = [];

afterEach(() => {
  for (const unsubs of sessions.splice(0)) for (const u of unsubs) u();
  for (const id of ["A", "B"]) useTelemetryStore.getState().removeDrone(id);
  select(null);
  useNodeRegistryStore.getState().clear();
});

function connectTwo() {
  const a = connect("A");
  const b = connect("B");
  sessions.push(a.unsubs, b.unsubs);
  return { a, b };
}

describe("per-drone telemetry", () => {
  it("shows each drone's own last attitude the moment the selection moves", () => {
    const { a, b } = connectTwo();
    select("A");
    a.emit("onAttitude", attitude(1));
    b.emit("onAttitude", attitude(2));
    b.emit("onAttitude", attitude(3));

    expect(shownRoll()).toBe(1);
    expect(useTelemetryStore.getState().attitude.length).toBe(1);

    // No frame arrives after the switch: B's history is already there.
    select("B");
    expect(shownRoll()).toBe(3);
    expect(useTelemetryStore.getState().attitude.toArray().map((s) => s.roll)).toEqual([2, 3]);

    // And A's was never reset by leaving it.
    select("A");
    expect(shownRoll()).toBe(1);
    expect(useTelemetryStore.getState().attitude.length).toBe(1);
  });

  it("keeps a background drone's frames out of the shown rings", () => {
    const { a, b } = connectTwo();
    select("A");
    a.emit("onAttitude", attitude(1));
    const shown = useTelemetryStore.getState().attitude;

    b.emit("onAttitude", attitude(9));

    expect(useTelemetryStore.getState().attitude).toBe(shown);
    expect(shownRoll()).toBe(1);
    expect(useTelemetryStore.getState().byDrone.get("B")?.rings.attitude.latest()?.roll).toBe(9);
  });

  it("shows an empty record once the selected drone's record is removed", () => {
    const { a } = connectTwo();
    select("A");
    a.emit("onAttitude", attitude(1));

    useTelemetryStore.getState().removeDrone("A");

    expect(useTelemetryStore.getState().byDrone.has("A")).toBe(false);
    expect(useTelemetryStore.getState().attitude.length).toBe(0);
  });

  it("reads arm state and mode from the selected node's registry entry", () => {
    const registry = useNodeRegistryStore.getState();
    for (const id of ["A", "B"]) registry.attachFc(id, id);
    registry.updateFcTelemetry("A", { armState: "armed", flightMode: "LOITER" });
    registry.updateFcTelemetry("B", { armState: "disarmed", flightMode: "STABILIZE" });

    select("A");
    expect(useDroneStore.getState().armState).toBe("armed");
    expect(useDroneStore.getState().flightMode).toBe("LOITER");

    select("B");
    expect(useDroneStore.getState().armState).toBe("disarmed");
    expect(useDroneStore.getState().flightMode).toBe("STABILIZE");

    // A node the registry has never heard reads unknown, never a guess.
    select("C");
    expect(useDroneStore.getState().armState).toBe("unknown");
    expect(useDroneStore.getState().flightMode).toBe("UNKNOWN");
  });
});

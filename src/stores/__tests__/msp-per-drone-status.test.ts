/**
 * @license GPL-3.0-only
 *
 * MSP status words (arming-disable flags, iNav nav status, the ADS-B traffic
 * list) land in each drone's own telemetry record; the store shows the
 * selected drone's. With two MSP drones connected, the pre-arm panel of the
 * drone being watched must never show the other drone's arming blockers or
 * traffic.
 */

import { afterEach, describe, expect, it } from "vitest";

import type { DroneProtocol } from "@/lib/protocol/types";
import {
  bindCallbackMethods,
  bindMspCallbackMethods,
  createCallbackStore,
  type CallbackStore,
} from "@/lib/protocol/mavlink-adapter/callbacks";
import { createMspTelemetryState, dispatchMspTelemetry } from "@/lib/protocol/msp-adapter/telemetry";
import { INAV_MSP } from "@/lib/protocol/msp/msp-decoders-inav";
import { bridgeTelemetry } from "../drone-manager-bridge";
import { useDroneManager } from "../drone-manager";
import { useTelemetryStore } from "../telemetry-store";

/** An MSP drone: the adapter's real callback store and telemetry dispatch. */
function mspDrone(id: string) {
  const cbs: CallbackStore = createCallbackStore();
  const protocol = {
    ...bindCallbackMethods(cbs),
    ...bindMspCallbackMethods(cbs),
  } as unknown as DroneProtocol;
  const state = createMspTelemetryState();
  const unsubs = bridgeTelemetry(id, id, protocol);
  const emit = (command: number, payload: Uint8Array) =>
    dispatchMspTelemetry(command, payload, cbs, null, [], state);
  return { unsubs, emit };
}

/** MSP2_INAV_STATUS with `flags` in the armingFlags word (offset 9). */
function inavStatus(flags: number): Uint8Array {
  const payload = new Uint8Array(17);
  new DataView(payload.buffer).setUint32(9, flags, true);
  return payload;
}

/** MSP_NAV_STATUS: mode, state, active waypoint action, wp number, error. */
function navStatus(mode: number, state: number, action: number): Uint8Array {
  return new Uint8Array([mode, state, action, 0, 0, 0, 0]);
}

/** MSP2_ADSB_VEHICLE_LIST carrying one aircraft. */
function adsbList(callsign: string, icao: number): Uint8Array {
  const name = new TextEncoder().encode(callsign);
  const payload = new Uint8Array(name.length + 1 + 24);
  payload.set(name, 0);
  const dv = new DataView(payload.buffer);
  const o = name.length + 1;
  dv.setUint32(o, icao, true);
  dv.setInt32(o + 4, 470000000, true);
  dv.setInt32(o + 8, 80000000, true);
  dv.setInt32(o + 12, 120000, true);
  dv.setUint16(o + 16, 900, true);
  dv.setUint32(o + 18, 500, true);
  payload[o + 22] = 1;
  payload[o + 23] = 60;
  return payload;
}

const bridges: (() => void)[][] = [];

function connectTwo() {
  const a = mspDrone("drone-a");
  const b = mspDrone("drone-b");
  bridges.push(a.unsubs, b.unsubs);
  useDroneManager.getState().selectDrone("drone-b");
  return { a, b };
}

afterEach(() => {
  for (const unsubs of bridges.splice(0)) for (const u of unsubs) u();
  useTelemetryStore.getState().removeDrone("drone-a");
  useTelemetryStore.getState().removeDrone("drone-b");
  useDroneManager.getState().selectDrone(null);
  useDroneManager.setState({ drones: new Map() });
});

describe("MSP status per drone", () => {
  it("keeps an unselected drone's arming flags off the shared store", () => {
    const { a, b } = connectTwo();

    a.emit(INAV_MSP.MSP2_INAV_STATUS, inavStatus(0x100));
    expect(useTelemetryStore.getState().armingFlags).toBeNull();

    b.emit(INAV_MSP.MSP2_INAV_STATUS, inavStatus(0x200));
    expect(useTelemetryStore.getState().armingFlags).toBe(0x200);
    expect(useTelemetryStore.getState().armingFlagCount).toBeNull();

    a.emit(INAV_MSP.MSP2_INAV_STATUS, inavStatus(0x100));
    expect(useTelemetryStore.getState().armingFlags).toBe(0x200);
    // The unselected drone's own record kept its word.
    expect(useTelemetryStore.getState().byDrone.get("drone-a")?.status.armingFlags).toBe(0x100);
  });

  it("keeps an unselected drone's nav status off the shared store", () => {
    const { a, b } = connectTwo();

    a.emit(INAV_MSP.MSP_NAV_STATUS, navStatus(2, 2, 0));
    expect(useTelemetryStore.getState().navState).toBeNull();

    b.emit(INAV_MSP.MSP_NAV_STATUS, navStatus(3, 5, 1));
    const s = useTelemetryStore.getState();
    expect([s.navMode, s.navState, s.navAction]).toEqual([3, 5, 1]);
  });

  it("publishes only the selected drone's traffic, through the traffic table", () => {
    const { a, b } = connectTwo();

    a.emit(INAV_MSP.MSP2_ADSB_VEHICLE_LIST, adsbList("AAA", 0xaaaaaa));
    expect(useTelemetryStore.getState().adsbVehicles).toEqual([]);

    b.emit(INAV_MSP.MSP2_ADSB_VEHICLE_LIST, adsbList("BBB", 0xbbbbbb));
    const traffic = useTelemetryStore.getState().adsbVehicles;
    expect(traffic.map((v) => v.icao)).toEqual([0xbbbbbb]);
    expect(traffic[0].callsign).toBe("BBB");
    expect(traffic[0].alt).toBe(120000);
  });
});

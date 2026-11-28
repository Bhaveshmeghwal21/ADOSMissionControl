/**
 * @module nodes/flight-guard
 * @description The protocol-level half of the "only a flight node flies"
 * rule. A managed session is wrapped once, when the drone manager adds it;
 * every flight action (arming, mode changes, takeoff/land/RTL, guided and
 * mission commands, uploads, motor and servo output tests, stick override)
 * asks {@link nodeCanFly} for the node's profile at call time and is refused
 * on a node that is not a vehicle. Reads, parameters, calibration and
 * firmware paths pass through untouched, so a Visor's sensor hub stays
 * configurable. UI surfaces hide the same actions through the same rule;
 * this guard is the floor every direct protocol call also meets.
 * @license GPL-3.0-only
 */

import type { CommandResult, DroneProtocol, ProtocolFacets } from "@/lib/protocol/types";
import { nodeCanFly, type NodeProfile } from "./node-profile";

/** Text for a refused flight action on a node that is not a vehicle. */
export const NOT_A_FLIGHT_NODE =
  "This node's flight controller is a sensor hub: flight commands are not offered";

/** Every protocol method that moves, arms or re-tasks the vehicle, or writes
 * a plan it would fly. `disarm` and `killSwitch` are deliberately absent: a
 * hub that is somehow armed must always be disarmable. */
const FLIGHT_METHODS: Record<string, true> = {
  arm: true,
  setFlightMode: true,
  returnToLaunch: true,
  land: true,
  takeoff: true,
  doLandStart: true,
  guidedGoto: true,
  orbit: true,
  setYaw: true,
  changeSpeed: true,
  setHome: true,
  pauseMission: true,
  resumeMission: true,
  setCurrentMissionItem: true,
  clearMission: true,
  uploadMission: true,
  uploadFenceMission: true,
  uploadRallyPoints: true,
  uploadSafehomes: true,
  uploadGeozones: true,
  motorTest: true,
  setMotorTestOutputs: true,
  actuatorTest: true,
  sendDshotCommand: true,
  setServo: true,
};

const REFUSED: CommandResult = { success: false, resultCode: -1, message: NOT_A_FLIGHT_NODE };

/** A method of `target` with the flight-action refusal applied, or the value itself. */
function guardedMember(target: object, prop: string | symbol, value: unknown, profileOf: () => NodeProfile | undefined): unknown {
  if (typeof prop !== "string" || typeof value !== "function") return value;
  if (Object.hasOwn(FLIGHT_METHODS, prop)) {
    return (...a: unknown[]) =>
      nodeCanFly(profileOf()) ? Reflect.apply(value, target, a) : Promise.resolve(REFUSED);
  }
  return value.bind(target);
}

/**
 * `protocol` with every flight action refused while `profileOf()` names a
 * node that cannot fly. The profile is read per call, so a profile that
 * arrives after the session attaches still applies. The facets are guarded
 * the same way (iNav safehome and geozone uploads, MSP motor and DShot
 * outputs are flight actions too).
 */
export function guardFlightActions(
  protocol: DroneProtocol,
  profileOf: () => NodeProfile | undefined,
): DroneProtocol {
  // One guarded view per facet object, so a facet keeps its identity across reads.
  const guardedFacets = new WeakMap<object, object>();
  const guardFacet = <T extends object>(facet: T | undefined): T | undefined => {
    if (!facet) return undefined;
    let guarded = guardedFacets.get(facet);
    if (!guarded) {
      guarded = new Proxy(facet, {
        get: (target, prop) => guardedMember(target, prop, Reflect.get(target, prop, target), profileOf),
      });
      guardedFacets.set(facet, guarded);
    }
    return guarded as T;
  };

  return new Proxy(protocol, {
    get(target, prop) {
      const value: unknown = Reflect.get(target, prop, target);
      if (prop === "getManualControlBlockedReason") {
        return () => {
          if (!nodeCanFly(profileOf())) return NOT_A_FLIGHT_NODE;
          return typeof value === "function" ? Reflect.apply(value, target, []) : null;
        };
      }
      if (prop === "facets") {
        const facets = value as ProtocolFacets;
        return {
          msp: guardFacet(facets.msp),
          inav: guardFacet(facets.inav),
          ftp: guardFacet(facets.ftp),
          camera: guardFacet(facets.camera),
        } satisfies ProtocolFacets;
      }
      if (prop === "sendManualControl" && typeof value === "function") {
        return (...a: unknown[]) => {
          if (nodeCanFly(profileOf())) Reflect.apply(value, target, a);
        };
      }
      return guardedMember(target, prop, value, profileOf);
    },
  });
}

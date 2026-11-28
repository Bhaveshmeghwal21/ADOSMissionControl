/**
 * Give one drone a live link and its own registry arm state, the two things
 * the armed parameter-write confirm reads for its target. It binds the
 * drone-selection leaf directly, so it works in tests that mock the drone
 * manager module as well as in tests that use the real one.
 *
 * @license GPL-3.0-only
 */

import type { ManagedDrone } from "@/stores/drone-manager";
import { bindDroneSelection } from "@/stores/drone-selection";
import { useNodeRegistryStore } from "@/stores/node-registry";
import type { NodeArmState } from "@/stores/node-registry/types";

/** Connect `droneId` (selected) and record `armState` in its registry entry. */
export function setTargetArmState(droneId: string, armState: NodeArmState): void {
  const drone = { id: droneId, name: droneId, protocol: { isConnected: true } } as unknown as ManagedDrone;
  bindDroneSelection(() => ({ drones: new Map([[droneId, drone]]), selectedDroneId: droneId }));
  const registry = useNodeRegistryStore.getState();
  registry.attachFc(droneId, droneId);
  registry.updateFcTelemetry(droneId, { armState });
}

/** Drop every connected drone and registry entry. */
export function clearTargetArmState(): void {
  bindDroneSelection(() => ({ drones: new Map(), selectedDroneId: null }));
  useNodeRegistryStore.getState().clear();
}

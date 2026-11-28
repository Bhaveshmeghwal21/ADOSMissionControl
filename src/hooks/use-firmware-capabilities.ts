import { useCallback } from "react";
import { useDroneManager, selectSelectedDrone } from "@/stores/drone-manager";
import type {
  ProtocolCapabilities,
  ProtocolFacets,
  FirmwareType,
  VehicleClass,
} from "@/lib/protocol/types";

interface FirmwareCapabilitiesResult {
  capabilities: ProtocolCapabilities | null;
  firmwareType: FirmwareType | null;
  vehicleClass: VehicleClass | null;
  isConnected: boolean;
  /** Check if a specific capability is supported */
  supports: (cap: keyof ProtocolCapabilities) => boolean;
  /** Check whether the connected link carries a facet (e.g. `inav`) */
  hasFacet: (facet: keyof ProtocolFacets) => boolean;
}

const NOT_CONNECTED = () => false;

export function useFirmwareCapabilities(): FirmwareCapabilitiesResult {
  const drone = useDroneManager(selectSelectedDrone);

  const protocol = drone?.protocol;
  const isConnected = !!protocol?.isConnected;
  const capabilities = isConnected ? protocol!.getCapabilities() : null;
  const handler = isConnected ? protocol!.getFirmwareHandler() : null;
  const vehicleInfo = isConnected ? protocol!.getVehicleInfo() : null;
  const facets = isConnected ? protocol!.facets : null;

  const supports = useCallback(
    (cap: keyof ProtocolCapabilities) => !!capabilities?.[cap],
    [capabilities],
  );
  const hasFacet = useCallback(
    (facet: keyof ProtocolFacets) => !!facets?.[facet],
    [facets],
  );

  if (!isConnected) {
    return {
      capabilities: null,
      firmwareType: null,
      vehicleClass: null,
      isConnected: false,
      supports: NOT_CONNECTED,
      hasFacet: NOT_CONNECTED,
    };
  }

  return {
    capabilities,
    firmwareType: handler?.firmwareType ?? vehicleInfo?.firmwareType ?? null,
    vehicleClass: handler?.vehicleClass ?? vehicleInfo?.vehicleClass ?? null,
    isConnected: true,
    supports,
    hasFacet,
  };
}

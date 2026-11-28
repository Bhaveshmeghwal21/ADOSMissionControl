/**
 * @module protocol/fc-firmware-label
 * @description Map the agent-reported FC firmware family (`fc_firmware`) to a
 * human display name. The agent derives `fc_firmware` from every verified
 * identity signal it has (the MSP variant from the USB descriptor, or the live
 * HEARTBEAT autopilot code that names ArduPilot vs PX4), so it already carries
 * everything `fc_variant` could name. Returns `undefined` when the family is
 * not identified, so callers can omit the label rather than render "Unknown".
 * @license GPL-3.0-only
 */

/**
 * Human-readable firmware name from the agent's FC firmware family.
 *
 * @param fcFirmware canonical family ("ardupilot" | "px4" | "betaflight" |
 *   "inav" | "unknown"); ArduPilot handlers may report the vehicle-suffixed
 *   form ("ardupilot-copter" etc.), which is normalised to "ArduPilot".
 * @returns the display name, or `undefined` when the family is not identified.
 */
export function fcFirmwareLabel(
  fcFirmware: string | null | undefined,
): string | undefined {
  return firmwareTokenToLabel((fcFirmware ?? "").trim().toLowerCase());
}

/**
 * The firmware · airframe flavor a node surface shows for an FC ("ArduPilot ·
 * VTOL", "PX4", "Betaflight"), or `undefined` when the family is not
 * identified.
 */
export function fcFlavorLabel(
  fcFirmware: string | null | undefined,
  frameType: string | null | undefined,
): string | undefined {
  const name = fcFirmwareLabel(fcFirmware);
  if (!name) return undefined;
  return frameType ? `${name} · ${frameType}` : name;
}

function firmwareTokenToLabel(token: string): string | undefined {
  if (token.startsWith("ardupilot")) return "ArduPilot";
  switch (token) {
    case "px4":
      return "PX4";
    case "betaflight":
      return "Betaflight";
    case "inav":
      return "iNav";
    default:
      return undefined;
  }
}

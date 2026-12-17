/**
 * @module input/rc-pad
 * @description An EdgeTX/OpenTX radio in USB Joystick mode read through the
 * Gamepad API: the spec values bound to the shared RC logic.
 *
 * @license GPL-3.0-only
 */

import {
  channelsFromGamepad,
  isRcTransmitterGamepadId,
  rcAxes,
  type RcConditioning,
  type RcSettings,
  type RcSpec,
} from "./rc-transmitter";
import rcSpecJson from "@/lib/cockpit-spec/rc-transmitter.json";
import layout from "@/lib/cockpit-spec/layout.json";

export const RC_SPEC = rcSpecJson as unknown as RcSpec;
export const RC_COND: RcConditioning = RC_SPEC.conditioning;
export const RC_DEFAULTS: RcSettings = RC_SPEC.defaults;
/** The kill switch's hold, the same as every surface's stop hold. */
export const RC_KILL_HOLD_MS: number = layout.holds_ms.stop;

/** Whether a `Gamepad.id` is an RC transmitter. */
export function isRcPad(id: string): boolean {
  return isRcTransmitterGamepadId(id, RC_SPEC);
}

/** The radio's channels and its conditioned `[roll, pitch, thr, yaw]`. */
export function readRcPad(
  gp: Gamepad,
  s: RcSettings,
): { channels: number[]; axes: [number, number, number, number] } {
  const channels = channelsFromGamepad(Array.from(gp.axes), Array.from(gp.buttons), RC_SPEC);
  return { channels, axes: rcAxes(channels, s, RC_COND) };
}

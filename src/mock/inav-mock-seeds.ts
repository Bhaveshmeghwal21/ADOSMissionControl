/**
 * Seed data for the demo iNav flight controller: the named settings, vehicle
 * info, and the FC configuration blocks (battery and mixer profiles, outputs,
 * servos, temperature sensors, serial ports, LED strip, OSD layout, global
 * variables). The mock clones every seed per instance, so one drone's edits
 * never leak into another's.
 *
 * @license GPL-3.0-only
 */

import type { CommandResult, VehicleInfo, MspSerialPort, HsvColor, BfLedModeColor } from "@/lib/protocol/types";
import type {
  INavWaypoint, INavSafehome, INavGeozone, INavGeozoneVertex, INavBatteryConfig, INavMixer, INavServoConfig,
  INavTimerOutputModeEntry, INavOutputMappingExt2Entry, INavTempSensorConfigEntry,
} from "@/lib/protocol/types/inav";
import type { SettingValue } from "@/lib/protocol/msp/settings";
import { SettingType } from "@/lib/protocol/msp/settings";

export function ok(message = "OK"): CommandResult { return { success: true, resultCode: 0, message }; }

/** Named setting entry stored in the in-memory map. */
export interface SettingEntry {
  type: number;
  value: number | string;
  /** The firmware range (settings.yaml), reported through SETTING_INFO. */
  min?: number;
  max?: number;
}

/** Map a stored setting entry to a typed SettingValue (mirrors the real decode). */
export function settingEntryToValue(entry: SettingEntry): SettingValue {
  const v = entry.value;
  switch (entry.type) {
    case SettingType.UINT8:  return { type: "uint8",  value: Number(v) };
    case SettingType.INT8:   return { type: "int8",   value: Number(v) };
    case SettingType.UINT16: return { type: "uint16", value: Number(v) };
    case SettingType.INT16:  return { type: "int16",  value: Number(v) };
    case SettingType.UINT32: return { type: "uint32", value: Number(v) };
    case SettingType.FLOAT:  return { type: "float",  value: Number(v) };
    case SettingType.STRING: return { type: "string", value: String(v) };
    default:                 return { type: "raw",    value: new Uint8Array([Number(v) & 0xff]) };
  }
}

/** Last DShot special command handed to the mock, for tests and debug panels. */
export interface INavMockDshotCommand {
  commandType: number;
  motorIndex: number;
  commands: number[];
}

// ── Vehicle info constants ────────────────────────────────────

export const INAV_QUAD_VEHICLE_INFO: VehicleInfo = {
  firmwareType: "inav", vehicleClass: "copter",
  firmwareVersionString: "INAV 7.1.2 (MSP API 2.5)",
  systemId: 1, componentId: 1, autopilotType: 0, vehicleType: 0,
};

export const INAV_PLANE_VEHICLE_INFO: VehicleInfo = {
  firmwareType: "inav", vehicleClass: "plane",
  firmwareVersionString: "INAV 7.1.2 (MSP API 2.5)",
  systemId: 1, componentId: 1, autopilotType: 0, vehicleType: 0,
};

// ── Config interface ──────────────────────────────────────────

export type INavVehicleClass = "copter" | "plane";

export interface INavMockConfig {
  vehicleClass: INavVehicleClass;
  missionWaypoints?: INavWaypoint[];
  safehomes?: INavSafehome[];
  geozones?: INavGeozone[];
  geozoneVertices?: INavGeozoneVertex[];
}

// ── Seed settings per vehicle class ──────────────────────────

export function seedSettings(vehicleClass: INavVehicleClass): Map<string, SettingEntry> {
  const m = new Map<string, SettingEntry>();
  const set = (k: string, t: number, v: number | string) => m.set(k, { type: t, value: v });

  set("nav_rth_altitude",                     SettingType.UINT16, 2500);
  set("nav_max_speed",                        SettingType.UINT16, 1000);
  set("nav_manual_speed",                     SettingType.UINT16, 800);
  set("nav_poshold_user_control_mode",        SettingType.UINT8,  0);
  set("nav_wp_max_distance_between_points",   SettingType.UINT32, 10000);
  set("failsafe_procedure",                   SettingType.UINT8,  0);
  set("failsafe_throttle",                    SettingType.UINT16, 1000);
  set("failsafe_delay",                       SettingType.UINT8,  5);
  set("platform_type",                        SettingType.UINT8,  vehicleClass === "plane" ? 1 : 0);
  set("motor_count",                          SettingType.UINT8,  vehicleClass === "plane" ? 1 : 4);
  set("servo_count",                          SettingType.UINT8,  vehicleClass === "plane" ? 5 : 0);
  set("safehome_max_distance",                SettingType.UINT32, 20000);
  set("battery_capacity",                     SettingType.UINT16, 2200);
  set("bat_cells",                            SettingType.UINT8,  4);
  set("vbat_min_cell_voltage",                SettingType.UINT16, 330);
  set("vbat_max_cell_voltage",                SettingType.UINT16, 420);
  set("vbat_warning_cell_voltage",            SettingType.UINT16, 350);

  // Settings the iNav configuration panels read, with the defaults and ranges
  // of iNav's settings.yaml, so demo mode shows what a real FC reports.
  const ranged = (k: string, t: number, v: number, min: number, max: number) =>
    m.set(k, { type: t, value: v, min, max });
  ranged("failsafe_procedure",                  SettingType.UINT8,  0,   0, 3);
  ranged("failsafe_min_distance",               SettingType.UINT16, 0,   0, 65000);
  ranged("failsafe_min_distance_procedure",     SettingType.UINT8,  1,   0, 3);
  ranged("nav_auto_speed",                      SettingType.UINT16, 500, 10, 2000);
  ranged("nav_manual_speed",                    SettingType.UINT16, 750, 10, 2000);
  ranged("nav_position_timeout",                SettingType.UINT8,  5,   0, 10);
  ranged("nav_user_control_mode",               SettingType.UINT8,  0,   0, 1);
  ranged("nav_mc_bank_angle",                   SettingType.UINT8,  35,  15, 45);
  ranged("nav_fw_bank_angle",                   SettingType.UINT8,  35,  5, 80);
  const pid: Array<[string, number]> = vehicleClass === "plane"
    ? [["nav_fw_pos_z_p", 30], ["nav_fw_pos_z_i", 5], ["nav_fw_pos_z_d", 10],
       ["nav_fw_pos_xy_p", 75], ["nav_fw_pos_xy_i", 5], ["nav_fw_pos_xy_d", 8],
       ["nav_fw_pos_hdg_p", 30], ["nav_fw_pos_hdg_i", 2], ["nav_fw_pos_hdg_d", 0]]
    : [];
  for (const [k, v] of [
    ["nav_mc_pos_z_p", 50], ["nav_mc_vel_z_p", 100], ["nav_mc_vel_z_i", 50], ["nav_mc_vel_z_d", 10],
    ["nav_mc_pos_xy_p", 65], ["nav_mc_vel_xy_p", 40], ["nav_mc_vel_xy_i", 15], ["nav_mc_vel_xy_d", 100],
    ["nav_mc_vel_xy_ff", 40], ["nav_mc_heading_p", 60], ...pid,
  ] as Array<[string, number]>) {
    ranged(k, SettingType.UINT8, v, 0, 255);
  }
  for (const end of ["center", "end"]) {
    ranged(`rate_dynamics_${end}_sensitivity`,  SettingType.UINT8,  100, 25, 175);
    ranged(`rate_dynamics_${end}_correction`,   SettingType.UINT8,  10,  10, 95);
    ranged(`rate_dynamics_${end}_weight`,       SettingType.UINT8,  0,   0, 95);
  }

  return m;
}

// ── FC configuration seeds ───────────────────────────────────
// The demo airframe is a 5-inch iNav quad (or the small plane variant) on an
// F7 board: 8 outputs across 4 timers, a 4S 2200 mAh pack, a 4-LED strip, and
// USB + 5 UARTs. Every seed below stays consistent with `seedSettings` above.

/** iNav legacy mixer preset ids for the two demo airframes. */
const MIXER_PRESET_QUADX = 3;
const MIXER_PRESET_AIRPLANE = 14;

/**
 * Three battery profiles, all wired for the same 4S pack the telemetry tick
 * drains, differing only in capacity. Profile 0 matches `seedSettings`.
 */
export const BATTERY_PROFILE_SEED: readonly INavBatteryConfig[] = [
  {
    capacityMah: 2200, capacityWarningMah: 440, capacityCriticalMah: 220,
    capacityUnit: 0, voltageScale: 1100, voltageSource: 0, cells: 4, cellDetect: 425,
    cellMin: 330, cellMax: 420, cellWarning: 350, currentScale: 400, currentOffset: 0,
  },
  {
    capacityMah: 1500, capacityWarningMah: 300, capacityCriticalMah: 150,
    capacityUnit: 0, voltageScale: 1100, voltageSource: 0, cells: 4, cellDetect: 425,
    cellMin: 330, cellMax: 420, cellWarning: 350, currentScale: 400, currentOffset: 0,
  },
  {
    capacityMah: 3000, capacityWarningMah: 600, capacityCriticalMah: 300,
    capacityUnit: 0, voltageScale: 1100, voltageSource: 0, cells: 4, cellDetect: 425,
    cellMin: 330, cellMax: 420, cellWarning: 350, currentScale: 400, currentOffset: 0,
  },
];

/** Motor slots the FC reports as MAX_SUPPORTED_MOTORS. */
const MOTOR_SLOT_COUNT = 12;

/** Servo slots iNav reports regardless of how many the mixer actually drives. */
export const SERVO_SLOT_COUNT = 8;

/**
 * Two mixer profiles for the same airframe. Profile 1 inverts the motor
 * direction (reversing yaw), which is the real reason a non-VTOL build
 * carries a second mixer profile.
 */
export function seedMixerProfiles(vehicleClass: INavVehicleClass): INavMixer[] {
  const plane = vehicleClass === "plane";
  const profile: INavMixer = {
    motorDirectionInverted: false,
    motorstopOnLow: false,
    platformType: plane ? 1 : 0,
    hasFlaps: plane,
    appliedMixerPreset: plane ? MIXER_PRESET_AIRPLANE : MIXER_PRESET_QUADX,
    maxSupportedMotors: MOTOR_SLOT_COUNT,
    maxSupportedServos: SERVO_SLOT_COUNT,
  };
  return [profile, { ...profile, motorDirectionInverted: true }];
}

/** Timer output usage flags: 1 = motor, 2 = servo, 4 = LED, 8 = serial. */
const OUTPUT_USAGE_MOTOR_SERVO = 0x03;
const OUTPUT_USAGE_SERVO_LED = 0x06;
const OUTPUT_USAGE_SERVO_SERIAL = 0x0a;

/** Eight outputs sharing four timers, the usual F7 stack layout. */
export const OUTPUT_MAPPING_SEED: readonly INavOutputMappingExt2Entry[] = [
  { timerId: 0, usageFlags: OUTPUT_USAGE_MOTOR_SERVO, specialLabels: 0 },
  { timerId: 0, usageFlags: OUTPUT_USAGE_MOTOR_SERVO, specialLabels: 0 },
  { timerId: 1, usageFlags: OUTPUT_USAGE_MOTOR_SERVO, specialLabels: 0 },
  { timerId: 1, usageFlags: OUTPUT_USAGE_MOTOR_SERVO, specialLabels: 0 },
  { timerId: 2, usageFlags: OUTPUT_USAGE_MOTOR_SERVO, specialLabels: 0 },
  { timerId: 2, usageFlags: OUTPUT_USAGE_MOTOR_SERVO, specialLabels: 0 },
  { timerId: 3, usageFlags: OUTPUT_USAGE_SERVO_LED, specialLabels: 0 },
  { timerId: 3, usageFlags: OUTPUT_USAGE_SERVO_SERIAL, specialLabels: 0 },
];

/**
 * iNav outputMode_e per timer: 0 = AUTO, 1 = MOTORS, 2 = SERVOS, 3 = LED.
 * Timers 0 and 1 carry the four motors, timer 3 the servo and LED pads.
 */
export const TIMER_OUTPUT_MODE_SEED: readonly INavTimerOutputModeEntry[] = [
  { timerId: 0, mode: 1 },
  { timerId: 1, mode: 1 },
  { timerId: 2, mode: 0 },
  { timerId: 3, mode: 2 },
];

/** Unassigned servo slot: 1000-2000 us travel, 100% rate. */
export const SERVO_CONFIG_DEFAULT: Readonly<INavServoConfig> = {
  min: 1000, max: 2000, middle: 1500, rate: 100,
};

/** iNav tempSensorType_e: 0 = none, 1 = LM75, 2 = DS18B20. Alarms in 0.1 C. */
export const TEMP_SENSOR_SLOT_COUNT = 8;

/** One 1-wire ESC probe and one I2C regulator probe; the rest unpopulated. */
export const TEMP_SENSOR_SEED: readonly INavTempSensorConfigEntry[] = [
  {
    type: 2, address: [0x28, 0x1a, 0x4c, 0x0b, 0x00, 0x00, 0x80, 0x3f],
    alarmMin: -100, alarmMax: 900, osdSymbol: 0, label: "ESC",
  },
  {
    type: 1, address: [0x48, 0, 0, 0, 0, 0, 0, 0],
    alarmMin: -100, alarmMax: 800, osdSymbol: 0, label: "VREG",
  },
];

export const TEMP_SENSOR_EMPTY: Readonly<INavTempSensorConfigEntry> = {
  type: 0, address: [0, 0, 0, 0, 0, 0, 0, 0], alarmMin: 0, alarmMax: 0, osdSymbol: 0, label: "",
};

/** Serial function bits (serialPortFunction_e) used by the seed. */
const SERIAL_FN_MSP = 1 << 0;
const SERIAL_FN_GPS = 1 << 1;
const SERIAL_FN_RX_SERIAL = 1 << 6;
const SERIAL_FN_ESC_SENSOR = 1 << 10;

/** Baud indices into the port table: 0 = auto, 4 = 57600, 5 = 115200, 7 = 250000. */
const PORT_BAUD_DEFAULTS = {
  mspBaudRate: 5, gpsBaudRate: 4, telemetryBaudRate: 0, blackboxBaudRate: 7,
} as const;

/** USB VCP (identifier 20) plus UART1-4 and UART6 (identifiers 0-3 and 5). */
export const SERIAL_PORT_SEED: readonly MspSerialPort[] = [
  { identifier: 20, functions: SERIAL_FN_MSP, ...PORT_BAUD_DEFAULTS },
  { identifier: 0, functions: SERIAL_FN_MSP, ...PORT_BAUD_DEFAULTS },
  { identifier: 1, functions: SERIAL_FN_RX_SERIAL, ...PORT_BAUD_DEFAULTS },
  { identifier: 2, functions: SERIAL_FN_GPS, ...PORT_BAUD_DEFAULTS },
  { identifier: 3, functions: 0, ...PORT_BAUD_DEFAULTS },
  { identifier: 5, functions: SERIAL_FN_ESC_SENSOR, ...PORT_BAUD_DEFAULTS },
];

/** LED_MAX_STRIP_LENGTH on the target boards. */
const LED_STRIP_LENGTH = 32;

/** Palette indices of the stock 16-colour LED table. */
const COLOR_BLACK = 0;
const COLOR_WHITE = 1;
const COLOR_RED = 2;
const COLOR_ORANGE = 3;
const COLOR_YELLOW = 4;
const COLOR_LIME_GREEN = 5;
const COLOR_GREEN = 6;
const COLOR_MINT_GREEN = 7;
const COLOR_CYAN = 8;
const COLOR_LIGHT_BLUE = 9;
const COLOR_BLUE = 10;
const COLOR_DARK_VIOLET = 11;
const COLOR_DEEP_PINK = 13;

/** Direction flag bits: N, E, S, W, up, down. */
const LED_DIR_NORTH = 1 << 0;
const LED_DIR_EAST = 1 << 1;
const LED_DIR_SOUTH = 1 << 2;
const LED_DIR_WEST = 1 << 3;
/** Overlay flag bits: bit 5 = indicator, bit 6 = warning. */
const LED_OVERLAY_INDICATOR = 1 << 5;
const LED_OVERLAY_WARNING = 1 << 6;
/** LED function index: 0 = colour, 1 = flight mode. */
const LED_FN_COLOR = 0;
const LED_FN_FLIGHT_MODE = 1;

/**
 * Pack one LED config the way the strip panel unpacks it: y bits 0-3, x bits
 * 4-7, function bits 8-11, overlays bits 12-21, colour bits 22-25, directions
 * bits 26-31. The final shift keeps it an unsigned 32-bit value.
 */
function packLedConfig(
  x: number, y: number, fn: number, overlays: number, color: number, directions: number,
): number {
  return (
    (((x & 0x0f) << 4) | (y & 0x0f)) |
    ((fn & 0x0f) << 8) |
    ((overlays & 0x3ff) << 12) |
    ((color & 0x0f) << 22) |
    ((directions & 0x3f) << 26)
  ) >>> 0;
}

/** Four arm LEDs on the 16x16 grid; the rest of the strip is unconfigured. */
export function seedLedStrip(): number[] {
  const leds = new Array<number>(LED_STRIP_LENGTH).fill(0);
  leds[0] = packLedConfig(0, 0, LED_FN_FLIGHT_MODE, LED_OVERLAY_INDICATOR, COLOR_WHITE, LED_DIR_NORTH | LED_DIR_WEST);
  leds[1] = packLedConfig(15, 0, LED_FN_FLIGHT_MODE, LED_OVERLAY_INDICATOR, COLOR_WHITE, LED_DIR_NORTH | LED_DIR_EAST);
  leds[2] = packLedConfig(15, 15, LED_FN_COLOR, LED_OVERLAY_WARNING, COLOR_RED, LED_DIR_SOUTH | LED_DIR_EAST);
  leds[3] = packLedConfig(0, 15, LED_FN_COLOR, LED_OVERLAY_WARNING, COLOR_RED, LED_DIR_SOUTH | LED_DIR_WEST);
  return leds;
}

/** The stock 16-entry HSV palette (hue 0-359, saturation and value 0-255). */
export const LED_COLOR_SEED: readonly HsvColor[] = [
  { h: 0, s: 0, v: 0 },       // black
  { h: 0, s: 0, v: 255 },     // white
  { h: 0, s: 255, v: 255 },   // red
  { h: 30, s: 255, v: 255 },  // orange
  { h: 60, s: 255, v: 255 },  // yellow
  { h: 90, s: 255, v: 255 },  // lime green
  { h: 120, s: 255, v: 255 }, // green
  { h: 150, s: 255, v: 255 }, // mint green
  { h: 180, s: 255, v: 255 }, // cyan
  { h: 210, s: 255, v: 255 }, // light blue
  { h: 240, s: 255, v: 255 }, // blue
  { h: 270, s: 255, v: 255 }, // dark violet
  { h: 300, s: 255, v: 255 }, // magenta
  { h: 330, s: 255, v: 255 }, // deep pink
  { h: 0, s: 0, v: 0 },
  { h: 0, s: 0, v: 0 },
];

/** Per-mode direction colours: mode 0-5 x direction 0-5 (N, E, S, W, up, down). */
const LED_MODE_DIRECTION_COLORS: ReadonlyArray<readonly number[]> = [
  [COLOR_WHITE, COLOR_DARK_VIOLET, COLOR_RED, COLOR_DEEP_PINK, COLOR_BLUE, COLOR_ORANGE],
  [COLOR_LIME_GREEN, COLOR_DARK_VIOLET, COLOR_ORANGE, COLOR_DEEP_PINK, COLOR_BLUE, COLOR_ORANGE],
  [COLOR_BLUE, COLOR_DARK_VIOLET, COLOR_YELLOW, COLOR_DEEP_PINK, COLOR_BLUE, COLOR_ORANGE],
  [COLOR_CYAN, COLOR_DARK_VIOLET, COLOR_YELLOW, COLOR_DEEP_PINK, COLOR_BLUE, COLOR_ORANGE],
  [COLOR_MINT_GREEN, COLOR_DARK_VIOLET, COLOR_ORANGE, COLOR_DEEP_PINK, COLOR_BLUE, COLOR_ORANGE],
  [COLOR_LIGHT_BLUE, COLOR_DARK_VIOLET, COLOR_RED, COLOR_DEEP_PINK, COLOR_BLUE, COLOR_ORANGE],
];

/** Special-colour slots (mode 6, functions 0-10). */
const LED_SPECIAL_COLORS: readonly number[] = [
  COLOR_GREEN, COLOR_BLUE, COLOR_WHITE, COLOR_BLACK, COLOR_BLACK,
  COLOR_RED, COLOR_ORANGE, COLOR_GREEN, COLOR_BLACK, COLOR_BLACK, COLOR_BLACK,
];

/** Mode index of the special-colour group and of the aux-channel entry. */
const LED_SPECIAL_MODE = 6;
const LED_AUX_MODE = 7;

/**
 * The 48 mode-colour triplets a real FC returns: 36 mode/direction entries,
 * 11 special colours, then the aux entry whose `color` is an RC channel.
 */
export function seedLedModeColors(): BfLedModeColor[] {
  const out: BfLedModeColor[] = [];
  LED_MODE_DIRECTION_COLORS.forEach((colors, mode) => {
    colors.forEach((color, fun) => out.push({ mode, fun, color }));
  });
  LED_SPECIAL_COLORS.forEach((color, fun) => out.push({ mode: LED_SPECIAL_MODE, fun, color }));
  out.push({ mode: LED_AUX_MODE, fun: 0, color: 0 });
  return out;
}

/** OSD item count, matching the `getOsdLayoutsHeader()` the mock reports. */
export const OSD_ITEM_COUNT = 79;

/**
 * Packed OSD element position: x bits 0-4, y bits 5-10, page bits 11-14,
 * visible bit 15 — the layout the OSD editor encodes and decodes.
 */
function packOsdPosition(x: number, y: number, visible: boolean): number {
  return (x & 0x1f) | ((y & 0x3f) << 5) | (visible ? 0x8000 : 0);
}

/**
 * Elements a stock layout shows, as `[itemIndex, x, y]`. Every other slot
 * reads back at position 0 with the visible bit clear.
 */
const OSD_VISIBLE_SEED: ReadonlyArray<readonly [number, number, number]> = [
  [0, 1, 1], [1, 12, 1], [2, 15, 8], [3, 14, 2], [5, 22, 1], [6, 1, 11],
  [7, 13, 11], [8, 10, 12], [9, 1, 7], [11, 1, 12], [12, 1, 13], [13, 26, 6],
  [14, 19, 1], [15, 23, 7], [22, 12, 2], [30, 14, 9], [31, 25, 9],
];

export function seedOsdItems(): Array<{ position: number }> {
  const items = Array.from({ length: OSD_ITEM_COUNT }, () => ({ position: 0 }));
  for (const [idx, x, y] of OSD_VISIBLE_SEED) items[idx] = { position: packOsdPosition(x, y, true) };
  return items;
}

/** Eight live global-variable slots, as logic conditions would leave them. */
export const GVAR_SEED: readonly number[] = [0, 1, 250, 0, 0, 1500, 0, 0];

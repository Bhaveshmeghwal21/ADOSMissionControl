/**
 * @module telemetry-store
 * @description Telemetry ring buffers kept per drone. Every connected drone
 * owns a record (`byDrone`): its 29 rings, its MSP status words and its ADS-B
 * list. The bridge writes each drone's frames into its own record, so nothing
 * is gated on selection and nothing is cleared on a switch. The top-level
 * fields show one record, the selected drone's: `showDrone` points them at it,
 * so the many surfaces that read `useTelemetryStore((s) => s.position)` see the
 * new drone's own history the moment the selection moves.
 * @license GPL-3.0-only
 */

import { create } from "zustand";
import { RingBuffer } from "@/lib/ring-buffer";
import { createVersionBumper, type VersionBumper } from "./coalesced-version";
import type { AttitudeData, PositionData, BatteryData, GpsData, VfrData, RcData, SysStatusData, RadioData, EkfData, VibrationData, ServoOutputData, WindData, TerrainData, LocalPositionData, DebugData, GimbalData, ObstacleData, ScaledImuData, HomePositionData, PowerStatusData, DistanceSensorData, FenceStatusData, EstimatorStatusData, CameraTriggerData, NavControllerData } from "@/lib/types";
import type { INavAdsbVehicle } from "@/lib/protocol/types/inav";

/** Generic scalar telemetry sample for derived/quality channels. */
export interface TelemetrySample {
  ts: number;
  value: number;
}

/** Telemetry sample whose value may be unknown (e.g. unknown distance). */
export interface NullableTelemetrySample {
  ts: number;
  value: number | null;
}

/**
 * Heuristic VIO quality from an ODOMETRY poseCovariance row-major
 * upper-triangular array. Indices 0, 6, 11 are the diagonal entries
 * for x, y, z position variance in the 6x6 covariance matrix.
 * Returns 0..100 where higher means tighter covariance.
 */
export function computeVioQuality(poseCovariance: number[] | undefined): number {
  if (!poseCovariance || poseCovariance.length < 12) return 0;
  const vx = poseCovariance[0];
  const vy = poseCovariance[6];
  const vz = poseCovariance[11];
  if (!Number.isFinite(vx) || !Number.isFinite(vy) || !Number.isFinite(vz)) return 0;
  const trace = vx + vy + vz;
  const q = 100 - trace * 10;
  if (q < 0) return 0;
  if (q > 100) return 100;
  return q;
}

/** Ring capacity per telemetry channel, sized as rate x 60 s of history. */
export const CHANNEL_CAPACITY = {
  attitude: 600,        // 10Hz x 60s
  position: 300,        // 5Hz x 60s
  battery: 120,         // 2Hz x 60s
  gps: 300,             // 5Hz x 60s
  gps2: 300,            // 5Hz x 60s — GPS2_RAW
  vfr: 600,             // 10Hz x 60s
  rc: 600,              // 10Hz x 60s
  sysStatus: 60,        // 1Hz x 60s
  radio: 120,           // 2Hz x 60s
  ekf: 60,
  vibration: 120,
  servoOutput: 300,
  wind: 60,
  terrain: 60,
  localPosition: 300,   // 5Hz x 60s
  debug: 300,           // variable
  gimbal: 60,           // 1Hz x 60s
  obstacle: 30,         // 0.5Hz x 60s
  scaledImu: 120,       // 2Hz x 60s
  homePosition: 12,     // 0.2Hz x 60s
  powerStatus: 60,      // 1Hz x 60s
  distanceSensor: 120,  // 2Hz x 60s
  fenceStatus: 60,      // 1Hz x 60s
  estimatorStatus: 60,  // 1Hz x 60s
  cameraTrigger: 100,   // event-driven
  navController: 120,   // 2Hz x 60s
  flowQuality: 1000,    // ~10-50Hz, 20-100s window
  flowDistance: 1000,
  vioQuality: 1000,
} as const satisfies Record<keyof TelemetryRings, number>;

/** Every telemetry ring buffer, keyed by channel. */
export interface TelemetryRings {
  attitude: RingBuffer<AttitudeData>;
  position: RingBuffer<PositionData>;
  battery: RingBuffer<BatteryData>;
  gps: RingBuffer<GpsData>;
  gps2: RingBuffer<GpsData>;
  vfr: RingBuffer<VfrData>;
  rc: RingBuffer<RcData>;
  sysStatus: RingBuffer<SysStatusData>;
  radio: RingBuffer<RadioData>;
  ekf: RingBuffer<EkfData>;
  vibration: RingBuffer<VibrationData>;
  servoOutput: RingBuffer<ServoOutputData>;
  wind: RingBuffer<WindData>;
  terrain: RingBuffer<TerrainData>;
  localPosition: RingBuffer<LocalPositionData>;
  debug: RingBuffer<DebugData>;
  gimbal: RingBuffer<GimbalData>;
  obstacle: RingBuffer<ObstacleData>;
  scaledImu: RingBuffer<ScaledImuData>;
  homePosition: RingBuffer<HomePositionData>;
  powerStatus: RingBuffer<PowerStatusData>;
  distanceSensor: RingBuffer<DistanceSensorData>;
  fenceStatus: RingBuffer<FenceStatusData>;
  estimatorStatus: RingBuffer<EstimatorStatusData>;
  cameraTrigger: RingBuffer<CameraTriggerData>;
  navController: RingBuffer<NavControllerData>;
  flowQuality: RingBuffer<TelemetrySample>;
  flowDistance: RingBuffer<NullableTelemetrySample>;
  vioQuality: RingBuffer<TelemetrySample>;
}

/** A fresh, empty ring per channel at its `CHANNEL_CAPACITY`. */
function makeRings(): TelemetryRings {
  const c = CHANNEL_CAPACITY;
  return {
    attitude: new RingBuffer(c.attitude),
    position: new RingBuffer(c.position),
    battery: new RingBuffer(c.battery),
    gps: new RingBuffer(c.gps),
    gps2: new RingBuffer(c.gps2),
    vfr: new RingBuffer(c.vfr),
    rc: new RingBuffer(c.rc),
    sysStatus: new RingBuffer(c.sysStatus),
    radio: new RingBuffer(c.radio),
    ekf: new RingBuffer(c.ekf),
    vibration: new RingBuffer(c.vibration),
    servoOutput: new RingBuffer(c.servoOutput),
    wind: new RingBuffer(c.wind),
    terrain: new RingBuffer(c.terrain),
    localPosition: new RingBuffer(c.localPosition),
    debug: new RingBuffer(c.debug),
    gimbal: new RingBuffer(c.gimbal),
    obstacle: new RingBuffer(c.obstacle),
    scaledImu: new RingBuffer(c.scaledImu),
    homePosition: new RingBuffer(c.homePosition),
    powerStatus: new RingBuffer(c.powerStatus),
    distanceSensor: new RingBuffer(c.distanceSensor),
    fenceStatus: new RingBuffer(c.fenceStatus),
    estimatorStatus: new RingBuffer(c.estimatorStatus),
    cameraTrigger: new RingBuffer(c.cameraTrigger),
    navController: new RingBuffer(c.navController),
    flowQuality: new RingBuffer(c.flowQuality),
    flowDistance: new RingBuffer(c.flowDistance),
    vioQuality: new RingBuffer(c.vioQuality),
  };
}

/** A telemetry channel name. */
export type TelemetryChannel = keyof TelemetryRings;

/** The sample type a channel's ring holds. */
export type TelemetrySampleOf<K extends TelemetryChannel> =
  TelemetryRings[K] extends RingBuffer<infer T> ? T : never;

/** The rings, keyed by channel with each element type restored. */
export type RingsByChannel = { [K in TelemetryChannel]: RingBuffer<TelemetrySampleOf<K>> };

/** A single structural downcast: the rings carry exactly these channels. */
export function ringsByChannel(rings: TelemetryRings): RingsByChannel {
  return rings;
}

/** The MSP status words and ADS-B list a drone reports beside its rings. */
interface TelemetryStatus {
  // iNav-specific fields (MSP_NAV_STATUS mode/state/activeWpAction)
  navMode: number | null;
  navState: number | null;
  navAction: number | null;
  navStatusUpdated: number;
  armingFlags: number | null;
  /** Betaflight ARMING_DISABLE_FLAGS_COUNT sent beside the word (the last flag
   * is ARM_SWITCH, so it fixes the bit layout); null for iNav, which has none. */
  armingFlagCount: number | null;
  /** When `armingFlags` was last received; 0 before any MSP status. */
  armingFlagsUpdatedAt: number;
  adsbVehicles: INavAdsbVehicle[];
  /** When `adsbVehicles` was last replaced; 0 before any traffic list. */
  adsbUpdatedAt: number;
}

const NO_STATUS: TelemetryStatus = {
  navMode: null,
  navState: null,
  navAction: null,
  navStatusUpdated: 0,
  armingFlags: null,
  armingFlagCount: null,
  armingFlagsUpdatedAt: 0,
  adsbVehicles: [],
  adsbUpdatedAt: 0,
};

/** One drone's telemetry. */
export interface DroneTelemetry {
  rings: TelemetryRings;
  status: TelemetryStatus;
  /** Advances (coalesced to one step per frame) whenever this drone records. */
  version: number;
}

interface DroneRecord extends DroneTelemetry {
  bumper: VersionBumper;
}

/** Writes one drone's frames into its own record. */
export interface DroneTelemetryWriter {
  push: <K extends TelemetryChannel>(channel: K, sample: TelemetrySampleOf<K>) => void;
  setNavStatus: (mode: number, state: number, action: number) => void;
  setArmingFlags: (flags: number, flagCount: number | null) => void;
  setAdsbVehicles: (vehicles: INavAdsbVehicle[]) => void;
}

interface TelemetryStoreState extends TelemetryRings, TelemetryStatus {
  /**
   * Advances when the shown drone records a sample (once per frame at most)
   * and synchronously when the shown record changes or is cleared.
   */
  _version: number;
  /** Every connected drone's record, created by the bridge, dropped on removal. */
  byDrone: ReadonlyMap<string, DroneTelemetry>;
  /** The drone the top-level fields show; null for an unbound record (replay). */
  shownDroneId: string | null;

  /** Create (or return) a drone's record and a writer bound to it. */
  addDrone: (droneId: string) => DroneTelemetryWriter;
  /** Drop a drone's record; when it is shown, show an empty one in its place. */
  removeDrone: (droneId: string) => void;
  /** Show a drone's record (an empty one when it has none yet, or for null). */
  showDrone: (droneId: string | null) => void;

  // Writes into the shown record: replay and the demo engine feed these.
  pushAttitude: (data: AttitudeData) => void;
  pushPosition: (data: PositionData) => void;
  pushBattery: (data: BatteryData) => void;
  pushGps: (data: GpsData) => void;
  pushGps2: (data: GpsData) => void;
  pushVfr: (data: VfrData) => void;
  pushRc: (data: RcData) => void;
  pushSysStatus: (data: SysStatusData) => void;
  pushRadio: (data: RadioData) => void;
  pushEkf: (data: EkfData) => void;
  pushVibration: (data: VibrationData) => void;
  pushServoOutput: (data: ServoOutputData) => void;
  pushWind: (data: WindData) => void;
  pushTerrain: (data: TerrainData) => void;
  pushLocalPosition: (data: LocalPositionData) => void;
  pushDebug: (data: DebugData) => void;
  pushGimbal: (data: GimbalData) => void;
  pushObstacle: (data: ObstacleData) => void;
  pushScaledImu: (data: ScaledImuData) => void;
  pushHomePosition: (data: HomePositionData) => void;
  pushPowerStatus: (data: PowerStatusData) => void;
  pushDistanceSensor: (data: DistanceSensorData) => void;
  pushFenceStatus: (data: FenceStatusData) => void;
  pushEstimatorStatus: (data: EstimatorStatusData) => void;
  pushCameraTrigger: (data: CameraTriggerData) => void;
  pushNavController: (data: NavControllerData) => void;
  pushFlowQuality: (ts: number, q: number) => void;
  pushFlowDistance: (ts: number, d: number | null) => void;
  pushVioQuality: (ts: number, q: number) => void;
  setNavStatus: (mode: number, state: number, action: number) => void;
  setArmingFlags: (flags: number, flagCount: number | null) => void;
  setAdsbVehicles: (vehicles: INavAdsbVehicle[]) => void;
  /** Empty the shown record. */
  clear: () => void;
}

const records = new Map<string, DroneRecord>();

/**
 * A fresh record. Its coalesced bumper advances the record's own version and,
 * while the record is shown, the store's `_version`: at 35+ pushes/sec that is
 * one Zustand set() per animation frame, and a background drone's frames cost
 * no React notification at all (see `./coalesced-version`).
 */
function makeRecord(): DroneRecord {
  const record: DroneRecord = {
    rings: makeRings(),
    status: { ...NO_STATUS },
    version: 0,
    bumper: createVersionBumper(() => {
      record.version++;
      if (record === shown) useTelemetryStore.setState((s) => ({ _version: s._version + 1 }));
    }),
  };
  return record;
}

/** The record the top-level fields show. */
let shown: DroneRecord = makeRecord();

/** Point the top-level fields at `record`, with one synchronous bump. */
function showRecord(record: DroneRecord, droneId: string | null): void {
  shown = record;
  useTelemetryStore.setState((s) => ({
    _version: s._version + 1,
    shownDroneId: droneId,
    ...record.rings,
    ...record.status,
  }));
}

function pushTo<K extends TelemetryChannel>(record: DroneRecord, channel: K, sample: TelemetrySampleOf<K>): void {
  ringsByChannel(record.rings)[channel].push(sample);
  record.bumper.scheduleVersionBump();
}

function setStatus(record: DroneRecord, patch: Partial<TelemetryStatus>): void {
  Object.assign(record.status, patch);
  if (record === shown) useTelemetryStore.setState(patch);
}

function writerFor(record: DroneRecord): DroneTelemetryWriter {
  return {
    push: (channel, sample) => pushTo(record, channel, sample),
    setNavStatus: (mode, state, action) =>
      setStatus(record, { navMode: mode, navState: state, navAction: action, navStatusUpdated: Date.now() }),
    setArmingFlags: (flags, flagCount) =>
      setStatus(record, { armingFlags: flags, armingFlagCount: flagCount, armingFlagsUpdatedAt: Date.now() }),
    setAdsbVehicles: (vehicles) =>
      setStatus(record, { adsbVehicles: vehicles.slice(0, 32), adsbUpdatedAt: Date.now() }),
  };
}

export const useTelemetryStore = create<TelemetryStoreState>(() => {
  const into = <K extends TelemetryChannel>(channel: K) =>
    (sample: TelemetrySampleOf<K>) => pushTo(shown, channel, sample);
  return {
    _version: 0,
    byDrone: records,
    shownDroneId: null,
    ...shown.rings,
    ...shown.status,

    addDrone: (droneId) => {
      let record = records.get(droneId);
      if (!record) {
        record = makeRecord();
        records.set(droneId, record);
        if (useTelemetryStore.getState().shownDroneId === droneId) showRecord(record, droneId);
      }
      return writerFor(record);
    },
    removeDrone: (droneId) => {
      const record = records.get(droneId);
      if (!record) return;
      record.bumper.cancelVersionBump();
      records.delete(droneId);
      if (record === shown) showRecord(makeRecord(), droneId);
    },
    showDrone: (droneId) => {
      const record = droneId === null ? undefined : records.get(droneId);
      if (record && record === shown) return;
      showRecord(record ?? makeRecord(), droneId);
    },

    pushAttitude: into("attitude"),
    pushPosition: into("position"),
    pushBattery: into("battery"),
    pushGps: into("gps"),
    pushGps2: into("gps2"),
    pushVfr: into("vfr"),
    pushRc: into("rc"),
    pushSysStatus: into("sysStatus"),
    pushRadio: into("radio"),
    pushEkf: into("ekf"),
    pushVibration: into("vibration"),
    pushServoOutput: into("servoOutput"),
    pushWind: into("wind"),
    pushTerrain: into("terrain"),
    pushLocalPosition: into("localPosition"),
    pushDebug: into("debug"),
    pushGimbal: into("gimbal"),
    pushObstacle: into("obstacle"),
    pushScaledImu: into("scaledImu"),
    pushHomePosition: into("homePosition"),
    pushPowerStatus: into("powerStatus"),
    pushDistanceSensor: into("distanceSensor"),
    pushFenceStatus: into("fenceStatus"),
    pushEstimatorStatus: into("estimatorStatus"),
    pushCameraTrigger: into("cameraTrigger"),
    pushNavController: into("navController"),
    pushFlowQuality: (ts, q) => pushTo(shown, "flowQuality", { ts, value: q }),
    pushFlowDistance: (ts, d) => pushTo(shown, "flowDistance", { ts, value: d }),
    pushVioQuality: (ts, q) => pushTo(shown, "vioQuality", { ts, value: q }),
    setNavStatus: (mode, state, action) => writerFor(shown).setNavStatus(mode, state, action),
    setArmingFlags: (flags, flagCount) => writerFor(shown).setArmingFlags(flags, flagCount),
    setAdsbVehicles: (vehicles) => writerFor(shown).setAdsbVehicles(vehicles),
    clear: () => {
      // Drop any bump scheduled by a push that landed in this frame; without
      // this it fires after the reset and notifies against the fresh rings.
      shown.bumper.cancelVersionBump();
      shown.rings = makeRings();
      shown.status = { ...NO_STATUS };
      // One synchronous bump for the reset itself: surfaces that select only
      // `_version` and read the rings through getState() must re-render against
      // the empty rings, not keep drawing the last sample.
      showRecord(shown, useTelemetryStore.getState().shownDroneId);
    },
  };
});

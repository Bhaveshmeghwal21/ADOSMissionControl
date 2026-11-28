/**
 * Emit helpers for the demo protocols.
 *
 * Each function fires every subscriber registered on the shared
 * `CallbackStore` (the one the real adapters use), so a demo frame reaches the
 * stores through the same drone-manager bridge a real frame does.
 *
 * @license GPL-3.0-only
 */

import type {
  AttitudeCallback,
  PositionCallback,
  BatteryCallback,
  GpsCallback,
  VfrCallback,
  RcCallback,
  CanFrameCallback,
  SysStatusCallback,
  RadioCallback,
  EkfCallback,
  VibrationCallback,
  ServoOutputCallback,
  WindCallback,
  TerrainCallback,
  ScaledImuCallback,
  ScaledPressureCallback,
  HomePositionCallback,
  GpsOriginCallback,
  PowerStatusCallback,
  DistanceSensorCallback,
  FenceStatusCallback,
  EstimatorStatusCallback,
  CameraTriggerCallback,
  NavControllerCallback,
  LocalPositionCallback,
  DebugCallback,
  GimbalAttitudeCallback,
  ObstacleDistanceCallback,
  CameraImageCapturedCallback,
  ExtendedSysStateCallback,
  FencePointCallback,
  SystemTimeCallback,
  AutopilotVersionCallback,
  UnifiedFlightMode,
  VehicleInfo,
  AccelCalPosition,
} from "@/lib/protocol/types";
import type { CallbackStore } from "@/lib/protocol/mavlink-adapter/callbacks";

function fire<T>(subscribers: ReadonlyArray<(data: T) => void>, data: T): void {
  for (const cb of subscribers) cb(data);
}

/** Fire statusText callbacks. */
export function emitStatusText(cbs: CallbackStore, severity: number, text: string): void {
  fire(cbs.statusTextCallbacks, { severity, text });
}

/** Fire heartbeat callbacks. */
export function emitHeartbeat(cbs: CallbackStore, armed: boolean, mode: UnifiedFlightMode, vehicleInfo: VehicleInfo, customMode?: number): void {
  fire(cbs.heartbeatCallbacks, { armed, mode, systemStatus: armed ? 4 : 3, vehicleInfo, customMode });
}

/** Fire accelCalPos callbacks. */
export function emitAccelCalPos(cbs: CallbackStore, position: AccelCalPosition): void {
  fire(cbs.accelCalPosCallbacks, { position });
}

// ── Generic emit helpers (one per telemetry type) ───────────

export function emitAttitude(cbs: CallbackStore, data: Parameters<AttitudeCallback>[0]): void { fire(cbs.attitudeCallbacks, data); }
export function emitPosition(cbs: CallbackStore, data: Parameters<PositionCallback>[0]): void { fire(cbs.positionCallbacks, data); }
export function emitBattery(cbs: CallbackStore, data: Parameters<BatteryCallback>[0]): void { fire(cbs.batteryCallbacks, data); }
export function emitGps(cbs: CallbackStore, data: Parameters<GpsCallback>[0]): void { fire(cbs.gpsCallbacks, data); }
export function emitVfr(cbs: CallbackStore, data: Parameters<VfrCallback>[0]): void { fire(cbs.vfrCallbacks, data); }
export function emitRc(cbs: CallbackStore, data: Parameters<RcCallback>[0]): void { fire(cbs.rcCallbacks, data); }
export function emitSysStatus(cbs: CallbackStore, data: Parameters<SysStatusCallback>[0]): void { fire(cbs.sysStatusCallbacks, data); }
export function emitRadio(cbs: CallbackStore, data: Parameters<RadioCallback>[0]): void { fire(cbs.radioCallbacks, data); }
export function emitEkf(cbs: CallbackStore, data: Parameters<EkfCallback>[0]): void { fire(cbs.ekfCallbacks, data); }
export function emitVibration(cbs: CallbackStore, data: Parameters<VibrationCallback>[0]): void { fire(cbs.vibrationCallbacks, data); }
export function emitServoOutput(cbs: CallbackStore, data: Parameters<ServoOutputCallback>[0]): void { fire(cbs.servoOutputCallbacks, data); }
export function emitWind(cbs: CallbackStore, data: Parameters<WindCallback>[0]): void { fire(cbs.windCallbacks, data); }
export function emitTerrain(cbs: CallbackStore, data: Parameters<TerrainCallback>[0]): void { fire(cbs.terrainCallbacks, data); }
export function emitScaledImu(cbs: CallbackStore, data: Parameters<ScaledImuCallback>[0]): void { fire(cbs.scaledImuCallbacks, data); }
export function emitScaledPressure(cbs: CallbackStore, data: Parameters<ScaledPressureCallback>[0]): void { fire(cbs.scaledPressureCallbacks, data); }
export function emitHomePosition(cbs: CallbackStore, data: Parameters<HomePositionCallback>[0]): void { fire(cbs.homePositionCallbacks, data); }
export function emitGpsOrigin(cbs: CallbackStore, data: Parameters<GpsOriginCallback>[0]): void { fire(cbs.gpsOriginCallbacks, data); }
export function emitPowerStatus(cbs: CallbackStore, data: Parameters<PowerStatusCallback>[0]): void { fire(cbs.powerStatusCallbacks, data); }
export function emitDistanceSensor(cbs: CallbackStore, data: Parameters<DistanceSensorCallback>[0]): void { fire(cbs.distanceSensorCallbacks, data); }
export function emitFenceStatus(cbs: CallbackStore, data: Parameters<FenceStatusCallback>[0]): void { fire(cbs.fenceStatusCallbacks, data); }
export function emitEstimatorStatus(cbs: CallbackStore, data: Parameters<EstimatorStatusCallback>[0]): void { fire(cbs.estimatorStatusCallbacks, data); }
export function emitCameraTrigger(cbs: CallbackStore, data: Parameters<CameraTriggerCallback>[0]): void { fire(cbs.cameraTriggerCallbacks, data); }
export function emitNavController(cbs: CallbackStore, data: Parameters<NavControllerCallback>[0]): void { fire(cbs.navControllerCallbacks, data); }
export function emitLocalPosition(cbs: CallbackStore, data: Parameters<LocalPositionCallback>[0]): void { fire(cbs.localPositionCallbacks, data); }
export function emitDebug(cbs: CallbackStore, data: Parameters<DebugCallback>[0]): void { fire(cbs.debugCallbacks, data); }
export function emitGimbalAttitude(cbs: CallbackStore, data: Parameters<GimbalAttitudeCallback>[0]): void { fire(cbs.gimbalAttitudeCallbacks, data); }
export function emitObstacleDistance(cbs: CallbackStore, data: Parameters<ObstacleDistanceCallback>[0]): void { fire(cbs.obstacleDistanceCallbacks, data); }
export function emitCameraImageCaptured(cbs: CallbackStore, data: Parameters<CameraImageCapturedCallback>[0]): void { fire(cbs.cameraImageCallbacks, data); }
export function emitExtendedSysState(cbs: CallbackStore, data: Parameters<ExtendedSysStateCallback>[0]): void { fire(cbs.extendedSysStateCallbacks, data); }
export function emitFencePoint(cbs: CallbackStore, data: Parameters<FencePointCallback>[0]): void { fire(cbs.fencePointCallbacks, data); }
export function emitSystemTime(cbs: CallbackStore, data: Parameters<SystemTimeCallback>[0]): void { fire(cbs.systemTimeCallbacks, data); }
export function emitAutopilotVersion(cbs: CallbackStore, data: Parameters<AutopilotVersionCallback>[0]): void { fire(cbs.autopilotVersionCallbacks, data); }
export function emitCanFrame(cbs: CallbackStore, data: Parameters<CanFrameCallback>[0]): void { fire(cbs.canFrameCallbacks, data); }

/**
 * INavMockProtocol : DroneProtocol implementation for iNav demo mode.
 *
 * Simulates an iNav flight controller over MSP: flight commands, waypoint
 * missions, safehomes, geozones and a 10 Hz telemetry tick. Its configuration
 * surface lives in `inav-mock-settings.ts` and `inav-mock-osd.ts`, its seed
 * data in `inav-mock-seeds.ts`. Every frame goes out through the shared
 * callback store the real adapters use, so the drone-manager bridge writes it
 * to this drone's own telemetry record, exactly as an iNav board's would be.
 *
 * @license GPL-3.0-only
 */

import type {
  DroneProtocol, Transport, VehicleInfo, CommandResult, ParameterValue,
  ProtocolCapabilities, FirmwareHandler, MissionItem, UnifiedFlightMode,
  LogEntry, LogDownloadProgressCallback, ProtocolFacets, MspFacet, InavFacet,
} from "@/lib/protocol/types";
import type { INavWaypoint, INavSafehome, INavGeozone, INavGeozoneVertex } from "@/lib/protocol/types/inav";
import { inavHandler } from "@/lib/protocol/firmware/inav";
import { ParamAbsentError } from "@/lib/protocol/mavlink-adapter/params";
import { createCallbackStore, bindCallbackMethods, bindMspCallbackMethods } from "@/lib/protocol/mavlink-adapter/callbacks";
import { INAV_WP_FLAG_LAST, INAV_WP_ACTION, INAV_LIMITS } from "@/lib/protocol/msp/msp-decoders-inav";
import type { ManualControlSample } from "./mock-control-samples";
import * as E from "./mock-protocol-emitters";
import { INavMockOsd } from "./inav-mock-osd";
import { ok, INAV_PLANE_VEHICLE_INFO, INAV_QUAD_VEHICLE_INFO, type INavMockConfig } from "./inav-mock-seeds";

export type { INavMockConfig, INavMockDshotCommand } from "./inav-mock-seeds";

/** The refusals the real iNav adapter gives, so demo shows the same answer. */
const INAV_NO_LAND: CommandResult = {
  success: false, resultCode: -1,
  message: 'Land is not available: iNav has no separate landing mode. Use return to home, which lands at the home point.',
};
const INAV_NO_GOTO: CommandResult = {
  success: false, resultCode: -1,
  message: 'Fly-to is not available: iNav takes a target position as an uploaded waypoint mission, not as a single command.',
};

/**
 * Full DroneProtocol implementation simulating an iNav flight controller. Like
 * the MSP adapter it carries the MSP and iNav facets itself.
 */
export class INavMockProtocol extends INavMockOsd implements DroneProtocol, MspFacet, InavFacet {
  readonly protocolName = "msp";
  readonly facets: ProtocolFacets = { msp: this, inav: this };

  private _connected = false;
  private _vehicleInfo: VehicleInfo;
  private cbs = createCallbackStore();
  private _on = bindCallbackMethods(this.cbs);
  private _msp = bindMspCallbackMethods(this.cbs);
  private tickTimers: ReturnType<typeof setInterval>[] = [];
  private disconnectCbs: Array<() => void> = [];

  private waypoints: INavWaypoint[] = [];
  private _lastManualControl: ManualControlSample | null = null;
  /** Every safehome slot the firmware has; an unused slot is disabled, as the FC reports it. */
  private safehomeSlots: INavSafehome[] = Array.from({ length: INAV_LIMITS.SAFEHOMES }, (_, index) => ({ index, enabled: false, lat: 0, lon: 0 }));
  private geozones: INavGeozone[] = [];
  private geozoneVertices: INavGeozoneVertex[] = [];

  // Telemetry drift state ────────────────────────────────────
  private lat: number;
  private lon: number;
  private battery = 100;
  private yaw = 0;
  private roll = 0;
  private pitch = 0;
  private sats = 12;
  /** The demo aircraft starts disarmed on the ground, like a freshly powered FC. */
  private armed = false;
  private mode: UnifiedFlightMode = "STABILIZE";
  private readonly baseLat: number;
  private readonly baseLon: number;

  constructor(config: INavMockConfig) {
    super(config.vehicleClass);
    this._vehicleInfo = config.vehicleClass === "plane" ? INAV_PLANE_VEHICLE_INFO : INAV_QUAD_VEHICLE_INFO;

    // Seed provided state
    if (config.missionWaypoints) this.waypoints = [...config.missionWaypoints];
    if (config.safehomes) {
      for (const sh of config.safehomes) {
        if (sh.index >= 0 && sh.index < INAV_LIMITS.SAFEHOMES) this.safehomeSlots[sh.index] = { ...sh };
      }
    }
    if (config.geozones) this.geozones = config.geozones.map((z) => ({ ...z }));
    if (config.geozoneVertices) this.geozoneVertices = config.geozoneVertices.map((v) => ({ ...v }));

    // Base position: just south-west of Bangalore (offset from main demo cluster)
    this.baseLat = config.vehicleClass === "plane" ? 12.920 : 12.925;
    this.baseLon = config.vehicleClass === "plane" ? 77.595 : 77.600;
    this.lat = this.baseLat;
    this.lon = this.baseLon;
  }

  // ── Connection ──────────────────────────────────────────────

  get isConnected(): boolean { return this._connected; }

  async connect(_t: Transport): Promise<VehicleInfo> {
    await new Promise<void>((r) => setTimeout(r, 300));
    this._connected = true;
    this.startMockTelemetryTick();
    return this._vehicleInfo;
  }

  async disconnect(): Promise<void> {
    const was = this._connected;
    this._connected = false;
    this.stopMockTelemetryTick();
    this.stopDisplayPort();
    if (was) for (const cb of [...this.disconnectCbs]) cb();
  }

  onDisconnect(cb: () => void): () => void {
    this.disconnectCbs.push(cb);
    return () => { this.disconnectCbs = this.disconnectCbs.filter((c) => c !== cb); };
  }

  // ── Info ────────────────────────────────────────────────────

  getVehicleInfo(): VehicleInfo { return this._vehicleInfo; }
  getCapabilities(): ProtocolCapabilities { return inavHandler.getCapabilities(); }
  getFirmwareHandler(): FirmwareHandler { return inavHandler; }

  // ── Mission (iNav 60-slot, multi-mission) ──────────────────

  async uploadMission(items: MissionItem[]): Promise<CommandResult> {
    this.waypoints = items.map((item, i) => ({
      number: i + 1,
      action: INAV_WP_ACTION.WAYPOINT,
      lat: item.x / 1e7,
      lon: item.y / 1e7,
      // MissionItem.z is meters (MAVLink convention). INavWaypoint.altitude is centimeters.
      altitude: Math.round(item.z * 100),
      p1: Math.round(item.param1 ?? 0),
      p2: Math.round(item.param2 ?? 0),
      p3: Math.round(item.param3 ?? 0),
      flag: i === items.length - 1 ? INAV_WP_FLAG_LAST : 0,
    }));
    return ok(`${items.length} waypoints uploaded`);
  }

  async downloadMission(): Promise<MissionItem[]> {
    await new Promise<void>((r) => setTimeout(r, 400));
    return this.waypoints.map((wp, i) => ({
      seq: i,
      frame: 3,
      command: 16,
      current: i === 0 ? 1 : 0,
      autocontinue: 1,
      param1: wp.p1,
      param2: wp.p2,
      param3: wp.p3,
      param4: 0,
      x: Math.round(wp.lat * 1e7),
      y: Math.round(wp.lon * 1e7),
      // INavWaypoint.altitude is centimeters. MissionItem.z is meters.
      z: wp.altitude / 100,
    }));
  }

  async setCurrentMissionItem(): Promise<CommandResult> { return ok("Mission item set"); }
  async clearMission(): Promise<CommandResult> { this.waypoints = []; return ok("Mission cleared"); }

  /** Read the raw INavWaypoint slots : used by tests and iNav-specific panels. */
  getINavWaypoints(): INavWaypoint[] { return [...this.waypoints]; }

  // ── Safehomes and geozones (the real adapter's table semantics) ──

  async downloadSafehomes(): Promise<INavSafehome[]> {
    return this.safehomeSlots.map((s) => ({ ...s }));
  }

  async uploadSafehomes(safehomes: INavSafehome[]): Promise<CommandResult> {
    if (safehomes.length > INAV_LIMITS.SAFEHOMES) {
      return { success: false, resultCode: -1, message: `This flight controller has ${INAV_LIMITS.SAFEHOMES} safehome slots; ${safehomes.length} do not fit` };
    }
    this.safehomeSlots = this.safehomeSlots.map((_, index) => ({ ...(safehomes[index] ?? { enabled: false, lat: 0, lon: 0 }), index }));
    return ok(`Wrote ${INAV_LIMITS.SAFEHOMES} safehome slots`);
  }

  async downloadGeozones(): Promise<{ zones: INavGeozone[]; vertices: INavGeozoneVertex[] }> {
    const zones = this.geozones.filter((z) => z.vertexCount > 0).map((z) => ({ ...z }));
    const kept = new Set(zones.map((z) => z.number));
    return { zones, vertices: this.geozoneVertices.filter((v) => kept.has(v.geozoneId)).map((v) => ({ ...v })) };
  }

  async uploadGeozones(zones: INavGeozone[], vertices: INavGeozoneVertex[]): Promise<CommandResult> {
    const outOfRange = zones.find((z) => z.number < 0 || z.number >= INAV_LIMITS.GEOZONES);
    if (outOfRange) {
      return { success: false, resultCode: -1, message: `Geozone ${outOfRange.number} is outside the ${INAV_LIMITS.GEOZONES} slots this flight controller has` };
    }
    this.geozones = zones.map((z) => ({ ...z }));
    const numbers = new Set(zones.map((z) => z.number));
    this.geozoneVertices = vertices.filter((v) => numbers.has(v.geozoneId)).map((v) => ({ ...v }));
    return ok(`Uploaded ${zones.length} geozones`);
  }

  // ── Commands ────────────────────────────────────────────────

  async arm(): Promise<CommandResult> {
    this.armed = true;
    E.emitStatusText(this.cbs, 6, "Arming motors");
    return ok("Armed");
  }
  async disarm(): Promise<CommandResult> {
    this.armed = false;
    E.emitStatusText(this.cbs, 6, "Disarming motors");
    return ok("Disarmed");
  }
  async setFlightMode(m: UnifiedFlightMode): Promise<CommandResult> {
    this.mode = m;
    E.emitStatusText(this.cbs, 6, `Mode change to ${m}`);
    return ok(`Mode: ${m}`);
  }
  // The navigation commands mirror the real adapter: iNav drives them by moving
  // an AUX switch into its mode range, and the demo aircraft has NAV RTH, NAV
  // LAUNCH, NAV WP and NAV POSHOLD assigned. Land is the exception and refuses
  // the same way, because iNav has no separate landing mode to switch to.
  async returnToLaunch(): Promise<CommandResult>   { E.emitStatusText(this.cbs, 6, "Returning to launch"); return ok("RTL"); }
  async land(): Promise<CommandResult>             { return INAV_NO_LAND; }
  async takeoff(alt: number): Promise<CommandResult> { E.emitStatusText(this.cbs, 6, `Taking off to ${alt}m`); return ok(`Takeoff ${alt}m`); }
  async killSwitch(confirmed: boolean): Promise<CommandResult> {
    if (!confirmed) return { success: false, resultCode: -1, message: "Flight termination requires explicit confirmation" };
    E.emitStatusText(this.cbs, 2, "KILL SWITCH ACTIVATED");
    return ok("Kill switch");
  }
  async guidedGoto(): Promise<CommandResult>       { return INAV_NO_GOTO; }
  async pauseMission(): Promise<CommandResult>     { return ok("Mission paused"); }
  async resumeMission(): Promise<CommandResult>    { return ok("Mission resumed"); }
  async commitParamsToFlash(): Promise<CommandResult> { return ok("Params saved to flash"); }
  async setHome(): Promise<CommandResult>          { return ok("Home set"); }
  async changeSpeed(): Promise<CommandResult>      { return ok("Speed changed"); }
  async setYaw(): Promise<CommandResult>           { return ok("Yaw set"); }
  async setGeoFenceEnabled(): Promise<CommandResult> { return ok("Geofence updated"); }
  async setServo(): Promise<CommandResult>         { return ok("Servo set"); }
  async cameraTrigger(): Promise<CommandResult>    { return ok("Camera triggered"); }
  async setGimbalAngle(): Promise<CommandResult>   { return ok("Gimbal set"); }
  async orbit(): Promise<CommandResult>            { return ok("Orbit started"); }
  async setEkfOrigin(): Promise<CommandResult>     { return ok("EKF origin set"); }
  async setEkfSourceSet(sourceSet: 1 | 2 | 3): Promise<{ ok: true } | { ok: false; reason: "px4-not-supported" | "no-ack" | "rejected" }> {
    if (sourceSet !== 1 && sourceSet !== 2 && sourceSet !== 3) {
      throw new TypeError(`setEkfSourceSet: sourceSet must be 1, 2, or 3 (received ${String(sourceSet)})`);
    }
    // iNav speaks MSP not MAVLink; the EKF source-set command has no counterpart here.
    return { ok: false, reason: "rejected" };
  }
  async enableFence(): Promise<CommandResult>      { return ok("Fence updated"); }
  async doLandStart(): Promise<CommandResult>      { return ok("Land start"); }
  async setRelay(): Promise<CommandResult>         { return ok("Relay set"); }
  async startRxPair(): Promise<CommandResult>      { return ok("RX pair started"); }
  async setMessageInterval(): Promise<CommandResult> { return ok("Interval set"); }
  async sendCommand(): Promise<CommandResult>      { return ok("Command sent"); }
  sendManualControl(roll: number, pitch: number, throttle: number, yaw: number, buttons: number): void {
    this._lastManualControl = { roll, pitch, throttle, yaw, buttons };
  }
  setRcChannelValues(): void {}

  /** Last stick frame handed to this mock, or null if none. */
  getLastManualControl(): ManualControlSample | null { return this._lastManualControl; }

  /** MSP semantics: the arming-disable word is the verdict, and the mock has no blockers. */
  async doPreArmCheck(): Promise<CommandResult> { return ok("Pre-arm checks passed"); }

  // ── Fence / Rally ───────────────────────────────────────────

  async uploadRallyPoints(): Promise<CommandResult> { return ok("Rally points uploaded"); }
  async downloadRallyPoints() { return []; }

  // ── Parameters ──────────────────────────────────────────────

  getCachedParameterNames(): string[] { return []; }
  async getAllParameters(): Promise<ParameterValue[]> { return []; }
  /** iNav exposes no MAVLink parameters at all — every name is absent, and the
   *  honest answer is a rejection, not `value: 0`. Returning 0 made every
   *  ArduPilot-shaped panel render fabricated zeros against an iNav demo
   *  vehicle, and left the `param_absent` UI branch unreachable in demo. */
  async getParameter(name: string): Promise<ParameterValue> { throw new ParamAbsentError(name); }
  async setParameter(name: string, value: number): Promise<CommandResult> { return ok(`${name} = ${value}`); }
  async resetParametersToDefault(): Promise<CommandResult> { return ok("Parameters reset"); }

  // ── Calibration ─────────────────────────────────────────────

  /**
   * iNav captures one accelerometer orientation per MSP_ACC_CALIBRATION; the
   * demo captures the next missing one (restarting at top-up once complete).
   * MSP_MAG_CALIBRATION stores new offsets.
   */
  async startCalibration(type: string): Promise<CommandResult> {
    if (type === "level") return { success: false, resultCode: -1, message: "iNav has no level calibration; correct the horizon with board alignment" };
    if (type === "accel") {
      if (this.accPositionFlags === 0x3f) this.accPositionFlags = 0x01;
      else {
        const next = [0, 1, 2, 3, 4, 5].find((bit) => (this.accPositionFlags & (1 << bit)) === 0);
        if (next !== undefined) this.accPositionFlags |= 1 << next;
      }
      return ok("Accelerometer calibration started");
    }
    if (type === "compass") {
      this.magZero = [this.magZero[0] + 12, this.magZero[1] - 7, this.magZero[2] + 4];
      return ok("Magnetometer calibration started");
    }
    return { success: false, resultCode: -1, message: `Calibration type '${type}' not supported by MSP` };
  }
  confirmAccelCalPos(): void {}
  async acceptCompassCal(): Promise<CommandResult>  { return ok("Compass cal accepted"); }
  async cancelCompassCal(): Promise<CommandResult>  { return ok("Compass cal cancelled"); }
  async cancelCalibration(): Promise<CommandResult> { return ok("Calibration cancelled"); }
  async startGnssMagCal(yawDeg: number): Promise<CommandResult> { return ok(`Compass calibrated for yaw ${yawDeg}°`); }

  // ── Log Download ────────────────────────────────────────────

  async getLogList(): Promise<LogEntry[]> { return []; }
  async downloadLog(_id: number, onProgress?: LogDownloadProgressCallback): Promise<Uint8Array> {
    if (onProgress) onProgress(1024, 1024);
    return new Uint8Array(1024);
  }
  async eraseAllLogs(): Promise<CommandResult> { return ok("Logs erased"); }
  cancelLogDownload(): void {}

  // ── Motor Test / Reboot ─────────────────────────────────────

  async motorTest(motor: number, throttle: number, duration: number): Promise<CommandResult> {
    if (this.armed) return { success: false, resultCode: -1, message: "Motor test refused: vehicle is armed" };
    E.emitStatusText(this.cbs, 6, `Motor ${motor} test: ${throttle}% for ${duration}s`);
    return ok(`Motor ${motor} tested`);
  }
  /** Accepted while disarmed; while armed only the stop goes through, as on a real FC. */
  async setMotorTestOutputs(throttlesPct: readonly number[], _durationSeconds: number): Promise<CommandResult> {
    if (throttlesPct.every((v) => v <= 0)) return ok("Motors idled");
    if (this.armed) return { success: false, resultCode: -1, message: "Motor test refused: vehicle is armed" };
    return ok("Motor outputs set");
  }
  async rebootToBootloader(): Promise<CommandResult> { return ok("Reboot to bootloader (mock)"); }
  async reboot(): Promise<CommandResult> { E.emitStatusText(this.cbs, 5, "Rebooting..."); return ok("Reboot (mock)"); }

  // ── Serial ──────────────────────────────────────────────────

  sendSerialData(): void {}
  async requestMessage(): Promise<CommandResult> { return ok("Message requested"); }

  // ── Telemetry tick ──────────────────────────────────────────

  /** Start the 10 Hz telemetry loop. Called on connect. */
  startMockTelemetryTick(): void {
    this.stopMockTelemetryTick();
    this.tickTimers.push(setInterval(() => this.emitTelemetry(Date.now()), 100));
  }

  stopMockTelemetryTick(): void {
    for (const t of this.tickTimers) clearInterval(t);
    this.tickTimers = [];
  }

  /** One telemetry frame set, as an iNav board streams it over MSP. */
  private emitTelemetry(ts: number): void {
    const flying = this.armed;

    // Slow drift around base position while flying; parked at base on the ground.
    this.lat = flying ? this.baseLat + Math.sin(ts / 30000) * 0.001 : this.baseLat;
    this.lon = flying ? this.baseLon + Math.cos(ts / 30000) * 0.001 : this.baseLon;

    // Attitude drift; on the ground only a sensor-noise wobble.
    this.roll  = Math.sin(ts / 4000) * (flying ? 12 : 0.3);
    this.pitch = Math.cos(ts / 5000) * (flying ? 8 : 0.3);
    if (flying) this.yaw = (this.yaw + 0.5) % 360;

    // Battery drains ~0.1%/sec at 10 Hz in flight only.
    if (flying) this.battery = Math.max(5, this.battery - 0.01);

    // GPS satellite count jitter
    this.sats = 11 + (Math.floor(ts / 5000) % 4);

    // Mirrors what an MSP link carries: attitude angles without body rates,
    // GPS position without vertical speed, and the baro altitude plus vario
    // on the VFR stream.
    E.emitAttitude(this.cbs, { roll: this.roll, pitch: this.pitch, yaw: this.yaw, timestamp: ts });
    const relAlt = flying ? 45 : 0;
    const climb = flying ? Math.cos(ts / 4000) * 0.5 : 0;
    E.emitPosition(this.cbs, flying
      ? {
          lat: this.lat, lon: this.lon,
          alt: 45 + Math.sin(ts / 8000) * 5,
          relativeAlt: relAlt,
          heading: this.yaw, groundSpeed: 5 + Math.sin(ts / 3000) * 2,
          airSpeed: 6,
          timestamp: ts,
        }
      : {
          lat: this.lat, lon: this.lon, alt: 0, relativeAlt: relAlt,
          heading: this.yaw, groundSpeed: 0, timestamp: ts,
        });
    E.emitVfr(this.cbs, { timestamp: ts, alt: relAlt, climb });
    const cellV = (16.8 * (this.battery / 100)) / 4;
    E.emitBattery(this.cbs, {
      id: 0,
      voltage: 16.8 * (this.battery / 100),
      current: flying ? 8 + Math.random() * 3 : 0.4,
      remaining: this.battery,
      consumed: (100 - this.battery) * 14.7,
      temperature: 31 + Math.random() * 5,
      cellVoltages: [cellV, cellV, cellV, cellV],
      timestamp: ts,
    });
    E.emitGps(this.cbs, {
      fixType: 3, satellites: this.sats,
      hdop: 0.9 + Math.random() * 0.3,
      lat: this.lat, lon: this.lon, alt: 920,
      timestamp: ts,
    });
    E.emitHeartbeat(this.cbs, this.armed, this.mode, this._vehicleInfo);

    // iNav status words, so NavStatePill, TrafficPill and the PreArmPanel
    // arming breakdown render against the demo drone as against a real FC.
    // In flight, cycle every 15 s through idle, a waypoint leg and RTH en
    // route, using the MSP_NAV_STATUS mode/state/action values the firmware
    // sends. On the ground navigation is idle.
    const modeCycle = [0, 3, 2]; // MW_GPS_MODE NONE, NAV, RTH
    const stateCycle = [0, 5, 2]; // MW_NAV_STATE NONE, WP_ENROUTE, RTH_ENROUTE
    const actionCycle = [0, 1, 0]; // NAV_WP_ACTION none, WAYPOINT, none
    const cycleIdx = flying ? Math.floor(ts / 15000) % stateCycle.length : 0;
    for (const cb of this.cbs.navStatusCallbacks) cb(modeCycle[cycleIdx], stateCycle[cycleIdx], actionCycle[cycleIdx]);
    // Arming flags: iNav's word carries ONLY the reasons arming is disabled,
    // and its enum starts at ARMED = 1<<2 — bits 0 and 1 are undefined and
    // the firmware never sets them. So "ready to arm" is the empty word.
    // While disarmed, every ~30 s raise NOT_LEVEL (bit 8) so PreArmPanel
    // shows a blocker; while armed the word carries ARMED | WAS_EVER_ARMED.
    const flags = this.armed ? 0x0000000c
      : Math.floor(ts / 30000) % 2 === 0 ? 0x00000000 : 0x00000100;
    for (const cb of this.cbs.armingFlagsCallbacks) cb(flags, null);
    // One simulated ADS-B aircraft orbiting 2 km east of the aircraft, as the
    // FC's ADS-B receiver reports it, so the TrafficPill shows a live contact.
    const orbitBearing = (ts / 200) % 360;
    const rad = (orbitBearing * Math.PI) / 180;
    for (const cb of this.cbs.adsbVehicleCallbacks) {
      cb({
        timestamp: ts,
        icao: 0xABCDEF,
        callsign: "DEMO01",
        lat: this.lat + (0.018 * Math.sin(rad)),
        lon: this.lon + (0.018 * Math.cos(rad)),
        altitudeM: 1200,
        altitudeGeometric: true,
        headingDeg: (orbitBearing + 90) % 360,
        emitterType: 1,
        tslc: 0,
      });
    }
  }

  // ── Subscriptions ────────────────────────────────────────────

  onAttitude = this._on.onAttitude; onPosition = this._on.onPosition;
  onBattery = this._on.onBattery; onGps = this._on.onGps;
  onVfr = this._on.onVfr; onRc = this._on.onRc;
  onStatusText = this._on.onStatusText; onEvent = this._on.onEvent; onHeartbeat = this._on.onHeartbeat;
  onParameter = this._on.onParameter; onSerialData = this._on.onSerialData;
  onSysStatus = this._on.onSysStatus; onRadio = this._on.onRadio;
  onMissionProgress = this._on.onMissionProgress; onEkf = this._on.onEkf;
  onVibration = this._on.onVibration; onServoOutput = this._on.onServoOutput;
  onWind = this._on.onWind; onTerrain = this._on.onTerrain;
  onMagCalProgress = this._on.onMagCalProgress; onMagCalReport = this._on.onMagCalReport;
  onAccelCalPos = this._on.onAccelCalPos; onHomePosition = this._on.onHomePosition;
  onAutopilotVersion = this._on.onAutopilotVersion; onPowerStatus = this._on.onPowerStatus;
  onDistanceSensor = this._on.onDistanceSensor; onFenceStatus = this._on.onFenceStatus;
  onNavController = this._on.onNavController; onScaledImu = this._on.onScaledImu;
  onScaledPressure = this._on.onScaledPressure; onEstimatorStatus = this._on.onEstimatorStatus;
  onCameraTrigger = this._on.onCameraTrigger; onLinkLost = this._on.onLinkLost;
  onLinkRestored = this._on.onLinkRestored; onLocalPosition = this._on.onLocalPosition;
  onDebug = this._on.onDebug; onGimbalAttitude = this._on.onGimbalAttitude;
  onObstacleDistance = this._on.onObstacleDistance; onCameraImageCaptured = this._on.onCameraImageCaptured;
  onAdsbVehicle = this._on.onAdsbVehicle;
  onExtendedSysState = this._on.onExtendedSysState; onFencePoint = this._on.onFencePoint;
  onSystemTime = this._on.onSystemTime; onRawImu = this._on.onRawImu;
  onRcChannelsRaw = this._on.onRcChannelsRaw; onRcChannelsOverride = this._on.onRcChannelsOverride;
  onMissionItem = this._on.onMissionItem; onAltitude = this._on.onAltitude;
  onWindCov = this._on.onWindCov; onAisVessel = this._on.onAisVessel;
  onGimbalManagerInfo = this._on.onGimbalManagerInfo; onGimbalManagerStatus = this._on.onGimbalManagerStatus;
  onCanFrame = this._on.onCanFrame;
  onOpticalFlow = this._on.onOpticalFlow; onOpticalFlowRad = this._on.onOpticalFlowRad;
  onOdometry = this._on.onOdometry;
  onVisionPositionEstimate = this._on.onVisionPositionEstimate;
  onVisionPositionDelta = this._on.onVisionPositionDelta;
  onArmingFlags = this._msp.onArmingFlags;
  onNavStatus = this._msp.onNavStatus;
}

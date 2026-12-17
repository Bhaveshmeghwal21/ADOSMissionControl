/**
 * @module agent/agent-client/client
 * @description The `AgentClient` class. Thin orchestrator that holds
 * the (baseUrl, apiKey) context and delegates each method to the
 * per-domain helper modules under this folder.
 * @license GPL-3.0-only
 */

import type {
  AgentStatus,
  CommandResult,
  FcSource,
  LanStatusFull,
  LogEntry,
  NetworkPeer,
  PeripheralInfo,
  ServiceInfo,
  SystemResources,
} from "../types";
import type {
  AgentTime,
  AgentVersion,
  BatteryHealth,
  ClaimAnswer,
  DisableAnswer,
  EnrollAnswer,
  HardwareCheckStatus,
  MavlinkPort,
  PairingInfo,
  RecordingList,
  RecordingStarted,
  RecordingStopped,
  ServiceRestart,
  SetupStatus,
  SigningCapability,
  SigningCounters,
  SupervisorRestart,
  TailscaleConnectResult,
  TailscaleStatus,
  VideoCameraList,
  VideoConfigBody,
  VideoProfile,
  VideoProfileState,
  VideoStatus,
} from "../agent-api.generated";
import * as system from "./system";
import * as setup from "./setup";
import * as extras from "./extras";
import * as camera from "./camera";
import * as battery from "./battery";
import * as remoteAccess from "./remote-access";
import { LoggingService } from "./logging";
import type { ArmedOverrideOptions, RequestContext } from "./transport";
import { agentSupports, fetchVersionInfo } from "./version-cache";
import { parseAgentDiagnostics, type AgentDiagnostics } from "../agent-diagnostics";
import type { VideoConfig, VideoLatencyReading } from "./types";
import type { CameraLegInput, RosterCamera } from "../camera-roster-types";

export class AgentClient {
  private ctx: RequestContext;

  /**
   * Durable log / telemetry / event / hardware store reader, through the
   * agent's observability proxy bridge.
   */
  readonly logging: LoggingService;

  /**
   * @param baseUrl The agent's own origin, or a ground station's relay-proxy
   *   prefix when `opts.relay` is set.
   * @param opts.relay Marks this client as reaching its agent through another
   *   node's radio relay. The relay bound on the ground station is 10 s, above
   *   the 6 s global fetch default, so a relay 504 would otherwise be aborted
   *   client-side and reported as a generic network failure instead of the
   *   honest gateway timeout. Raising the global default instead would slow
   *   every direct-LAN failure by 9 s.
   */
  constructor(baseUrl: string, apiKey?: string | null, opts?: { relay?: boolean }) {
    this.ctx = {
      baseUrl: baseUrl.replace(/\/+$/, ""),
      apiKey: apiKey ?? null,
      relay: opts?.relay ?? false,
      defaultTimeoutMs: opts?.relay ? 15_000 : undefined,
    };
    this.logging = new LoggingService(this.ctx);
  }

  // ── Status / system / services / logs / params / commands ──────

  getStatus(): Promise<AgentStatus> {
    return system.getStatus(this.ctx);
  }

  /**
   * Fetch the agent's wire-protocol version + capability flags. Returns null
   * when the read fails. Cached for 5 minutes per baseUrl+apiKey.
   */
  getVersion(opts?: { force?: boolean }): Promise<AgentVersion | null> {
    return fetchVersionInfo(this.ctx, opts);
  }

  /** Convenience: does the agent advertise the named capability? */
  async supports(capability: string): Promise<boolean> {
    const info = await this.getVersion();
    return agentSupports(info, capability);
  }

  getServices(): Promise<ServiceInfo[]> {
    return system.getServices(this.ctx);
  }

  getSystemResources(): Promise<SystemResources> {
    return system.getSystemResources(this.ctx);
  }

  getLogs(params?: { level?: string; limit?: number }): Promise<LogEntry[]> {
    return system.getLogs(this.ctx, params);
  }

  sendCommand(cmd: string, args?: unknown[]): Promise<CommandResult> {
    return system.sendCommand(this.ctx, cmd, args);
  }

  getConfig(): Promise<Record<string, unknown>> {
    return system.getConfig(this.ctx);
  }

  /**
   * Write a single config value via PUT /api/config. Dot-separated
   * key paths are supported (e.g. `ground_station.display.type`). The
   * agent coerces the string value to the underlying field type. A
   * flight-affecting key is refused while armed unless `opts.force` is set.
   */
  setConfigValue(
    key: string,
    value: string,
    opts?: ArmedOverrideOptions,
  ): Promise<{ status?: string; key?: string; value?: unknown; error?: string }> {
    return system.setConfigValue(this.ctx, key, value, opts);
  }

  restartService(name: string, opts?: ArmedOverrideOptions): Promise<ServiceRestart> {
    return system.restartService(this.ctx, name, opts);
  }

  restartSupervisor(opts?: ArmedOverrideOptions): Promise<SupervisorRestart> {
    return system.restartSupervisor(this.ctx, opts);
  }

  getFullStatus(): Promise<LanStatusFull> {
    return system.getFullStatus(this.ctx);
  }

  /** The agent's command-path verdicts off `/api/status/full`. */
  async getAgentDiagnostics(): Promise<AgentDiagnostics | null> {
    return parseAgentDiagnostics(await system.getFullStatus(this.ctx));
  }

  /** Enumerate serial devices the router can bind as the FC link. */
  getMavlinkPorts(): Promise<MavlinkPort[]> {
    return system.getMavlinkPorts(this.ctx);
  }

  /** Point the MAVLink router at a chosen FC source via PUT /api/config.
   * Refused while armed unless `opts.force` is set. */
  setMavlinkSource(
    source: FcSource,
    opts?: { serialPort?: string; baudRate?: number } & ArmedOverrideOptions,
  ): Promise<void> {
    return system.setMavlinkSource(this.ctx, source, opts);
  }

  /** Measure control-plane RTT to the agent (`GET /api/ping`). */
  ping(): Promise<{ rttMs: number; pong: number } | null> {
    return system.pingAgent(this.ctx);
  }

  /** Per-pack battery health, prediction and anomalies (`GET /api/v1/battery`). */
  getBatteryHealth(): Promise<BatteryHealth> {
    return battery.getBatteryHealth(this.ctx);
  }

  // ── Remote access (Tailscale) ──────────────────────────────────

  getTailscaleStatus(): Promise<TailscaleStatus> {
    return remoteAccess.getTailscaleStatus(this.ctx);
  }

  installTailscale(): Promise<TailscaleStatus> {
    return remoteAccess.installTailscale(this.ctx);
  }

  connectTailscale(authKey?: string): Promise<TailscaleConnectResult> {
    return remoteAccess.connectTailscale(this.ctx, authKey);
  }

  setTailscaleHttps(enabled: boolean): Promise<TailscaleStatus> {
    return remoteAccess.setTailscaleHttps(this.ctx, enabled);
  }

  logoutTailscale(): Promise<TailscaleStatus> {
    return remoteAccess.logoutTailscale(this.ctx);
  }

  // ── Setup wizard + LCD display ─────────────────────────────────

  getSetupStatus(): Promise<SetupStatus> {
    return setup.getSetupStatus(this.ctx);
  }

  getHardwareCheck(): Promise<HardwareCheckStatus> {
    return setup.getHardwareCheck(this.ctx);
  }

  refreshHardwareCheck(): Promise<HardwareCheckStatus> {
    return setup.refreshHardwareCheck(this.ctx);
  }

  setDisplayPage(
    page: string,
  ): Promise<{ ok?: boolean; activePage?: string }> {
    return setup.setDisplayPage(this.ctx, page);
  }

  startDisplayCalibration(): Promise<{ ok?: boolean; message?: string }> {
    return setup.startDisplayCalibration(this.ctx);
  }

  /** Ask the HDMI kiosk panel to open its touch-calibration wizard. */
  startTouchCalibration(): Promise<setup.TouchCalibrationStart> {
    return setup.startTouchCalibration(this.ctx);
  }

  /** Read the stored fit and whether a wizard request is still queued. */
  getTouchCalibrationStatus(): Promise<setup.TouchCalibrationStatus> {
    return setup.getTouchCalibrationStatus(this.ctx);
  }

  applySetup(update: Record<string, unknown>): Promise<setup.SetupApplyResponse> {
    return setup.applySetup(this.ctx, update);
  }

  // ── Peripherals ────────────────────────────────────────────────

  getPeripherals(): Promise<PeripheralInfo[]> {
    return extras.getPeripherals(this.ctx);
  }

  scanPeripherals(): Promise<PeripheralInfo[]> {
    return extras.scanPeripherals(this.ctx);
  }

  // ── Fleet ──────────────────────────────────────────────────────

  getPeers(): Promise<NetworkPeer[]> {
    return extras.getPeers(this.ctx);
  }

  // ── Video ──────────────────────────────────────────────────────

  getVideoStatus(): Promise<VideoStatus | null> {
    return extras.getVideoStatus(this.ctx);
  }

  listCameras(): Promise<VideoCameraList> {
    return extras.listCameras(this.ctx);
  }

  /** Set this drone's video attention profile, or take/renew a hero lease
   * when `lease` is given (`POST /api/video/profile`). */
  setVideoProfile(
    profile: VideoProfile,
    lease?: extras.VideoProfileLeaseRequest,
  ): Promise<VideoProfileState> {
    return extras.setVideoProfile(this.ctx, profile, lease);
  }

  /** Release one holder's hero lease (`DELETE /api/video/profile?holder=`). */
  releaseVideoProfile(holder: string): Promise<VideoProfileState> {
    return extras.releaseVideoProfile(this.ctx, holder);
  }

  /** The reconciled camera-management roster (`GET /api/video/roster`):
   * declared legs + discovered devices + live state, with per-camera
   * orientation / purpose / owner / state. */
  getCameraRoster(): Promise<RosterCamera[]> {
    return camera.getCameraRoster(this.ctx);
  }

  /** Persist the operator's declared camera leg list (`PUT /api/video/roster`).
   * The agent merges by owner + restarts the video pipeline. */
  setCameraRoster(cameras: CameraLegInput[]): Promise<void> {
    return camera.setCameraRoster(this.ctx, cameras);
  }

  /** Make the camera at `devicePath` the primary stream (a roster write; the
   * agent restarts the video pipeline). */
  switchCamera(devicePath: string): Promise<void> {
    return camera.switchPrimaryCamera(this.ctx, devicePath);
  }

  getVideoConfig(): Promise<VideoConfig | null> {
    return extras.getVideoConfig(this.ctx);
  }

  setVideoConfig(body: VideoConfigBody, opts?: ArmedOverrideOptions): Promise<VideoConfig | null> {
    return extras.setVideoConfig(this.ctx, body, opts);
  }

  getVideoLatency(): Promise<VideoLatencyReading | null> {
    return extras.getVideoLatency(this.ctx);
  }

  getTime(): Promise<AgentTime | null> {
    return extras.getTime(this.ctx);
  }

  // ── Recording ──────────────────────────────────────────────────

  startRecording(): Promise<RecordingStarted> {
    return extras.startRecording(this.ctx);
  }

  stopRecording(): Promise<RecordingStopped> {
    return extras.stopRecording(this.ctx);
  }

  listRecordings(): Promise<RecordingList> {
    return extras.listRecordings(this.ctx);
  }

  // ── Pairing ────────────────────────────────────────────────────

  getPairingInfo(): Promise<PairingInfo> {
    return extras.getPairingInfo(this.ctx);
  }

  claimLocally(userId: string): Promise<ClaimAnswer> {
    return extras.claimLocally(this.ctx, userId);
  }

  // ── MAVLink signing ────────────────────────────────────────────

  getSigningCapability(): Promise<SigningCapability> {
    return extras.getSigningCapability(this.ctx);
  }

  enrollSigningKey(
    keyHex: string,
    linkId: number,
    agentHoldsKey = false,
  ): Promise<EnrollAnswer> {
    return extras.enrollSigningKey(this.ctx, keyHex, linkId, agentHoldsKey);
  }

  disableSigningOnFc(): Promise<DisableAnswer> {
    return extras.disableSigningOnFc(this.ctx);
  }

  getSigningCounters(): Promise<SigningCounters> {
    return extras.getSigningCounters(this.ctx);
  }
}

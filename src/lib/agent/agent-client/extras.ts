/**
 * @module agent/agent-client/extras
 * @description Per-domain method bundles for the agent REST client:
 * peripherals, fleet, video, recordings, pairing, and MAVLink signing.
 * Each function takes a `RequestContext` so the AgentClient class
 * re-exposes them as instance methods without embedding the network
 * details in the class body.
 * @license GPL-3.0-only
 */

import type { z } from "zod";
import {
  AGENT_ROUTES,
  type AgentTime,
  type ClaimAnswer,
  type DisableAnswer,
  type EnrollAnswer,
  type PairingInfo,
  type RecordingList,
  type RecordingStarted,
  type RecordingStopped,
  type SigningCapability,
  type SigningCounters,
  type VideoCameraList,
  type VideoConfigBody,
  type VideoProfile,
  type VideoProfileState,
  type VideoStatus,
} from "../agent-api.generated";
import type { NetworkPeer, PeripheralInfo } from "../types";
import { NetworkPeerListSchema, PeripheralListSchema } from "../schemas";
import {
  AgentArmedRefusal,
  AgentHttpError,
  agentRequest,
  type ArmedOverrideOptions,
  type RequestContext,
} from "./transport";
import type { VideoConfig, VideoLatencyReading } from "./types";

// ── Peripherals ───────────────────────────────────────────────

export function getPeripherals(ctx: RequestContext): Promise<PeripheralInfo[]> {
  return agentRequest<PeripheralInfo[]>(ctx, "/api/peripherals", {
    schema: PeripheralListSchema as z.ZodType<PeripheralInfo[]>,
    allowSchemaFallback: true,
  });
}

export function scanPeripherals(ctx: RequestContext): Promise<PeripheralInfo[]> {
  return agentRequest<PeripheralInfo[]>(ctx, "/api/peripherals/scan", {
    method: "POST",
    schema: PeripheralListSchema as z.ZodType<PeripheralInfo[]>,
    allowSchemaFallback: true,
  });
}

// ── Fleet ─────────────────────────────────────────────────────

export function getPeers(ctx: RequestContext): Promise<NetworkPeer[]> {
  return agentRequest<NetworkPeer[]>(ctx, AGENT_ROUTES.getFleetPeers.path, {
    schema: NetworkPeerListSchema as z.ZodType<NetworkPeer[]>,
    allowSchemaFallback: true,
  });
}

// ── Video ─────────────────────────────────────────────────────

/** The video pipeline state, or null when the read fails (a ground station
 * or a rig with no video pipeline). */
export async function getVideoStatus(
  ctx: RequestContext,
): Promise<VideoStatus | null> {
  const route = AGENT_ROUTES.getVideo;
  try {
    return await agentRequest(ctx, route.path, {
      schema: route.response,
      allowSchemaFallback: true,
    });
  } catch {
    return null;
  }
}

/** Enumerate cameras the agent has detected, plus the current
 * primary/secondary role assignments. */
export function listCameras(ctx: RequestContext): Promise<VideoCameraList> {
  const route = AGENT_ROUTES.getVideoCameras;
  return agentRequest(ctx, route.path, { schema: route.response, allowSchemaFallback: true });
}

/** Live snapshot of the adaptive bitrate / FEC / radio config. */
export async function getVideoConfig(
  ctx: RequestContext,
): Promise<VideoConfig | null> {
  const route = AGENT_ROUTES.getVideoConfig;
  try {
    // The schema checks the closed fields; `VideoConfig` names the
    // `adaptive` / `link` / `hopping` blocks the contract leaves open.
    const view = await agentRequest(ctx, route.path, {
      schema: route.response,
      allowSchemaFallback: true,
    });
    return view as unknown as VideoConfig;
  } catch {
    return null;
  }
}

/** Apply zero or more video / radio tuning knobs. A radio knob is refused
 * while the vehicle is armed: that refusal is rethrown as `AgentArmedRefusal`
 * so the caller can ask the operator and resend with `force`; any other
 * failure reads as null. */
export async function setVideoConfig(
  ctx: RequestContext,
  body: VideoConfigBody,
  opts?: ArmedOverrideOptions,
): Promise<VideoConfig | null> {
  const route = AGENT_ROUTES.postVideoConfig;
  try {
    const view = await agentRequest(ctx, route.path, {
      method: "POST",
      body: JSON.stringify(opts?.force ? { ...body, force: true } : body),
      schema: route.response,
      allowSchemaFallback: true,
    });
    return view as unknown as VideoConfig;
  } catch (err) {
    if (err instanceof AgentArmedRefusal) throw err;
    return null;
  }
}

/** Publish-side video latency reading sourced from the SEI probe on the
 * drone-side LocalVideoTap. */
export async function getVideoLatency(
  ctx: RequestContext,
): Promise<VideoLatencyReading | null> {
  const route = AGENT_ROUTES.getVideoLatency;
  try {
    return (await agentRequest(ctx, route.path, {
      schema: route.response,
      allowSchemaFallback: true,
    })) as VideoLatencyReading;
  } catch {
    return null;
  }
}

/** A hero lease request: `holder` is 1-64 chars of `[A-Za-z0-9._:-]`,
 * `leaseS` 5-120 s. The holder renews by sending the same request again. */
export interface VideoProfileLeaseRequest {
  holder: string;
  leaseS: number;
}

/** Agent's encoder-socket client bound (10 s) plus margin: a profile switch
 * respawns the encoder and the route answers only once it is applied. */
const VIDEO_PROFILE_TIMEOUT_MS = 12_000;

/** Set the drone's video attention profile (`POST /api/video/profile`). With
 * `lease`, a `hero` request takes or renews that holder's lease instead of
 * changing the base profile. A ground station answers 404 and a rig with no
 * video pipeline 503. */
export function setVideoProfile(
  ctx: RequestContext,
  profile: VideoProfile,
  lease?: VideoProfileLeaseRequest,
): Promise<VideoProfileState> {
  const body = lease
    ? { profile, holder: lease.holder, lease_s: lease.leaseS }
    : { profile };
  const route = AGENT_ROUTES.postVideoProfile;
  return agentRequest(ctx, route.path, {
    method: "POST",
    body: JSON.stringify(body),
    timeoutMs: VIDEO_PROFILE_TIMEOUT_MS,
    schema: route.response,
  });
}

/** Release one holder's hero lease (`DELETE /api/video/profile?holder=`).
 * Idempotent: an unknown holder still answers 200. */
export function releaseVideoProfile(
  ctx: RequestContext,
  holder: string,
): Promise<VideoProfileState> {
  const route = AGENT_ROUTES.deleteVideoProfile;
  return agentRequest(ctx, `${route.path}?holder=${encodeURIComponent(holder)}`, {
    method: "DELETE",
    timeoutMs: VIDEO_PROFILE_TIMEOUT_MS,
    schema: route.response,
  });
}

/** Wall-clock + monotonic timestamps from the drone. */
export async function getTime(
  ctx: RequestContext,
): Promise<AgentTime | null> {
  try {
    const route = AGENT_ROUTES.getTime;
    return await agentRequest(ctx, route.path, { schema: route.response });
  } catch {
    return null;
  }
}

// ── Recording ─────────────────────────────────────────────────

/** Start the ground station's recorder (`POST
 * /api/v1/ground-station/recording/start`). The recorder is the ground
 * station's own capture of the received feed; the drone profile has no HTTP
 * recorder (its `/api/video/record/*` routes answer 501, and this route 404s
 * off a ground station). The route parses a JSON body, so an empty object is
 * sent when there is no filename hint. A capture already running is a 409. */
export function startRecording(ctx: RequestContext): Promise<RecordingStarted> {
  const route = AGENT_ROUTES.postV1GroundStationRecordingStart;
  return agentRequest(ctx, route.path, {
    method: "POST",
    body: "{}",
    schema: route.response,
  });
}

/** Stop the ground station's in-flight capture. No active capture is a 409.
 * A capture whose ffmpeg exited while wanted continued in a new segment file:
 * `segments` lists every file in order and `interrupted_count` how often that
 * happened. */
export function stopRecording(ctx: RequestContext): Promise<RecordingStopped> {
  const route = AGENT_ROUTES.postV1GroundStationRecordingStop;
  return agentRequest(ctx, route.path, { method: "POST", schema: route.response });
}

/** List the ground station's recording files. A failure throws so the caller
 * can say the list could not be read instead of showing an empty, idle list. */
export function listRecordings(ctx: RequestContext): Promise<RecordingList> {
  const route = AGENT_ROUTES.getV1GroundStationRecordingList;
  return agentRequest(ctx, route.path, { schema: route.response });
}

// ── Pairing ───────────────────────────────────────────────────

export function getPairingInfo(ctx: RequestContext): Promise<PairingInfo> {
  const route = AGENT_ROUTES.getPairingInfo;
  return agentRequest(ctx, route.path, { schema: route.response });
}

export function claimLocally(
  ctx: RequestContext,
  userId: string,
): Promise<ClaimAnswer> {
  const route = AGENT_ROUTES.postPairingClaim;
  return agentRequest(ctx, route.path, {
    method: "POST",
    body: JSON.stringify({ user_id: userId }),
    schema: route.response,
  });
}

// ── MAVLink signing ───────────────────────────────────────────
//
// The agent holds no key material. These endpoints cover capability
// detection, one-shot FC enrollment (key_hex zeroized after), FC
// clearing, and passive signed-frame counters.
//
// The two WRITES carry a 30 s deadline rather than the 6 s default.
// Enrollment sends SETUP_SIGNING twice with a deliberate 200 ms gap, over a
// link that may be a congested radio, and the agent only answers after the
// second send. Aborting at 6 s does not undo the first frame: the FC can end
// up enrolled while the GCS reports failure, which is the one outcome that
// locks the operator out of their own aircraft. Waiting is strictly safer
// than a premature abort here, and `SIGNING_WRITE_TIMEOUT_MS` still bounds it.
const SIGNING_WRITE_TIMEOUT_MS = 30_000;

export function getSigningCapability(
  ctx: RequestContext,
): Promise<SigningCapability> {
  const route = AGENT_ROUTES.getMavlinkSigningCapability;
  return agentRequest(ctx, route.path, { schema: route.response });
}

/** The FC may already hold the new key: the agent sent the first
 * SETUP_SIGNING frame but the confirming repeat failed (HTTP 500 with
 * `partially_applied: true`). The caller must keep the key and verify the
 * signing state instead of discarding it. */
export class SigningPartialEnrollError extends Error {
  /** First 8 hex of sha256(key): a fingerprint, never the key. */
  readonly keyId: string | null;

  constructor(message: string, keyId: string | null) {
    super(message);
    this.name = "SigningPartialEnrollError";
    this.keyId = keyId;
  }
}

/** Enroll a signing key on the FC. ArduPilot never acknowledges SETUP_SIGNING,
 * so after sending the agent watches the FC for a few seconds: `verified` is
 * true only when a frame from the FC arrived signed with the new key. With
 * `agentHoldsKey` the node also keeps the key so its own traffic (heartbeat,
 * stream rates, param sweep, swarm setpoints) is signed; that only takes
 * effect where the node enables agent signing. Throws
 * `SigningPartialEnrollError` when the agent reports a partially-applied
 * enrollment; every other non-2xx answer stays an `AgentHttpError`. */
export async function enrollSigningKey(
  ctx: RequestContext,
  keyHex: string,
  linkId: number,
  agentHoldsKey = false,
): Promise<EnrollAnswer> {
  const route = AGENT_ROUTES.postMavlinkSigningEnrollFc;
  try {
    return await agentRequest(ctx, route.path, {
      method: "POST",
      body: JSON.stringify({
        key_hex: keyHex,
        link_id: linkId,
        agent_holds_key: agentHoldsKey,
      }),
      timeoutMs: SIGNING_WRITE_TIMEOUT_MS,
      schema: route.response,
    });
  } catch (err) {
    if (err instanceof AgentHttpError && err.status === 500) {
      let body: { detail?: unknown; partially_applied?: unknown; key_id?: unknown } = {};
      try {
        body = JSON.parse(err.body) as typeof body;
      } catch {
        /* not JSON: a plain enrollment failure */
      }
      if (body.partially_applied === true) {
        throw new SigningPartialEnrollError(
          typeof body.detail === "string" ? body.detail : "enrollment may have partially applied",
          typeof body.key_id === "string" ? body.key_id : null,
        );
      }
    }
    throw err;
  }
}

/** Clear the FC's signing key. `verified` is true only when an unsigned frame
 * from the FC arrived after the empty key was sent. */
export function disableSigningOnFc(
  ctx: RequestContext,
): Promise<DisableAnswer> {
  const route = AGENT_ROUTES.postMavlinkSigningDisableOnFc;
  return agentRequest(ctx, route.path, {
    method: "POST",
    timeoutMs: SIGNING_WRITE_TIMEOUT_MS,
    schema: route.response,
  });
}

/** Passive signed-frame counters. An agent with no signed-frame observer
 * reports `observed: false` with every count null: the counts were not
 * measured, which is not the same as zero. */
export function getSigningCounters(
  ctx: RequestContext,
): Promise<SigningCounters> {
  const route = AGENT_ROUTES.getMavlinkSigningCounters;
  return agentRequest(ctx, route.path, { schema: route.response });
}

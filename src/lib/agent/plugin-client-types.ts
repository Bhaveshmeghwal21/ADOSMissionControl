/**
 * @module PluginClientTypes
 * @description Wire shapes the agent's plugin lifecycle endpoints
 * (`/api/plugins/*`) answer with, read by `PluginAgentClient`.
 *
 * @license GPL-3.0-only
 */

import type { GcsIsolation } from "@/lib/plugins/types";

export interface PluginAgentInstallSummary {
  ok: true;
  plugin_id: string;
  version: string;
  signer_id: string | null;
  risk: "low" | "medium" | "high" | "critical";
  permissions_requested: string[];
}

/**
 * Manifest preview returned by the non-committing /parse endpoint.
 * The install dialog renders this before the operator approves
 * permissions; the actual /install call comes only on consent.
 */
export interface PluginAgentParseSummary {
  ok: true;
  plugin_id: string;
  version: string;
  name: string;
  description: string;
  author: string;
  license: string;
  risk: "low" | "medium" | "high" | "critical";
  signer_id: string | null;
  signed: boolean;
  halves: Array<"agent" | "gcs">;
  permissions: Array<{ id: string; required: boolean }>;
  /** The downloaded archive's SHA-256, present on the `parse_from_url`
   * response so the GCS can pin the subsequent install to the exact bytes the
   * operator reviewed. Absent on the multipart `/parse` response. */
  archive_sha256?: string;
  /** Shared-vocabulary named icon the manifest declares at the top level,
   * when the agent parse carries one. Drives the pop-up header glyph on the
   * install-from-URL / already-installed path. */
  icon?: string | null;
}

/**
 * Per-model delivery outcome the agent reports for a plugin's declared
 * vision model references (one entry per model id): `resolved` (with a
 * `path`), `needs_model` (sideload or fix the source) or `verify_failed`
 * (a fetched file failed its pinned digest). `reason` carries the detail.
 */
export interface PluginModelStatusEntry {
  state: "resolved" | "needs_model" | "verify_failed" | string;
  model_id: string;
  runtime?: string | null;
  path?: string | null;
  reason?: string | null;
}

/**
 * Readiness of a service a plugin declares (one entry per service), from the
 * agent's probe; `reason` carries the detail when not ready.
 */
export interface PluginServiceStatusEntry {
  name: string;
  ready: boolean;
  reason?: string | null;
}

export interface PluginAgentManifestDetail {
  install: {
    plugin_id: string;
    version: string;
    source: string;
    source_uri: string | null;
    signer_id: string | null;
    manifest_hash: string;
    status: string;
    /** The signer was revoked while the vehicle was armed; the host
     * disables the plugin on disarm. */
    revocation_pending: boolean;
    /** Why the host stopped or refused the plugin (`tampered: <detail>`,
     * `signer_revoked`, `revocation_list_unreadable`), null when it has not
     * failed. */
    failure_reason: string | null;
    /** A newer registry version the agent's update check found, or null
     * when the plugin is current (absent on agents that predate the check). */
    update_available?: { version: string } | null;
    /** Model-delivery outcome, present only when the plugin declares models. */
    model_status?: PluginModelStatusEntry[] | null;
    /** Per-service readiness, present only when the plugin declares services. */
    service_status?: PluginServiceStatusEntry[] | null;
    installed_at: number;
    enabled_at: number | null;
    permissions: Record<
      string,
      { granted: boolean; granted_at: number | null }
    >;
  };
  manifest: {
    id: string;
    version: string;
    name: string;
    risk: "low" | "medium" | "high" | "critical";
    license: string;
    halves: Array<"agent" | "gcs">;
    permissions: Array<{ id: string; required: boolean }>;
    /** MCP tools / resources / prompts declared across both halves, each
     * with a `half` marker. Exposed to MCP clients only while the plugin
     * holds `mcp.expose` (see `granted_capabilities`). */
    mcp?: { tools?: unknown[]; resources?: unknown[]; prompts?: unknown[] };
    /** The GCS half's entrypoint + slot contributions, or null for an
     * agent-only plugin. Lets a LAN GCS build the contribution set and
     * locate the module to fetch from this agent. */
    gcs: {
      /** Null for a GCS half with no iframe or inline module (parameters,
       * skills or settings only). */
      entrypoint: string | null;
      /** How the GCS half mounts. */
      isolation: GcsIsolation;
      contributes: {
        panels: Array<Record<string, unknown>>;
        overlays: Array<Record<string, unknown>>;
        notifications: Array<Record<string, unknown>>;
        skills: Array<Record<string, unknown>>;
        /** Node-detail tab contributions, optionally profile-narrowed. The
         * iframe slot is also surfaced under `panels`; this array carries the
         * per-tab `profile`. */
        tabs: Array<Record<string, unknown>>;
        /** Declarative parameter contributions the GCS renders natively in
         * the plugin's settings panel. */
        parameters: Array<Record<string, unknown>>;
        /** Target-action contributions surfaced in the cockpit target-overlay
         * popup (designate a clicked detection + flip a per-drone config key). */
        target_actions: Array<Record<string, unknown>>;
        /** Agent-sidebar pages and node surfaces. */
        agent_pages: unknown[];
        node_surfaces: unknown[];
        /** Native settings sections, models, mission templates and map
         * overlays. */
        settings: unknown[];
        models: unknown[];
        mission_templates: unknown[];
        map_overlays: unknown[];
      };
      locales: string[];
    } | null;
  };
  /** Capability ids currently granted to the plugin (for ui.slot.* gating
   * without a cloud round-trip). */
  granted_capabilities: string[];
}

/** One topic's latest published entry in a plugin's state sidecar. */
export interface PluginStateEntry {
  /** The plugin's event payload for the topic (arbitrary JSON). */
  payload: unknown;
  /** Wall-clock ms the agent recorded the event. */
  ts_ms: number;
}

/** A plugin's published-state sidecar, keyed by topic. */
export type PluginStateResponse = Record<string, PluginStateEntry>;

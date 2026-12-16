/**
 * @module PluginInstallTransportTypes
 * @description Shared types for the agent install transports (file upload
 * and install-from-URL). The dialog owns the target resolution; the
 * transports receive the validated inputs and return the install outcome.
 * @license GPL-3.0-only
 */

import type { InstallManifestSummary } from "../install-dialog/types";

/** Result of a successful install kickoff. The dialog hands this back to
 * the caller so the progress toast can subscribe by job id and the
 * caller can route the operator to the right place. */
export interface InstallKickoffResult {
  /** The agent's job id (returned in the install response). */
  jobId: string;
  /** Plugin id from the manifest. The progress toast renders this. */
  pluginId: string;
  /** Display name from the manifest. */
  pluginName: string;
  /** Device the install was queued against. */
  deviceId: string;
  /** True once the drone's agent confirmed the plugin is enabled right
   * after the install. */
  enabledOnAgent: boolean;
  /** Anything the operator must know about an install that did happen:
   * permissions the drone did not grant, or an enable that failed. */
  notice?: string;
}

/** The LAN install routes answer only when the install is over: the agent
 * installs vendored wheels (bounded at 300 s) before it replies, and the
 * install-from-URL route first downloads the archive (also bounded at
 * 300 s). The browser waits past those bounds so the agent's own verdict
 * arrives; aborting sooner would not stop the install on the drone. */
export const LAN_FILE_INSTALL_TIMEOUT_MS = 360_000;
export const LAN_URL_INSTALL_TIMEOUT_MS = 660_000;

/** Common input shape for both transports. */
export interface TransportContext {
  file: File;
  manifest: InstallManifestSummary;
  grantedPermissions: ReadonlyArray<string>;
  deviceId: string;
  deviceName: string;
}

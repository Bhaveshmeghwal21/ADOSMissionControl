/**
 * @module use-install-handler
 * @description Extracted install-orchestration callback for the plugin
 * install dialog. The orchestrator (`PluginInstallDialog`) owns the
 * stage + error state and the resolved transport/lanTarget; this hook
 * builds the actual install kickoff, demo-mode short-circuit, and
 * registry-vs-file branching that used to live inline in
 * `handleApprove`.
 *
 * Splitting this out keeps the orchestrator under the LOC ceiling
 * without changing behaviour. The hook returns a stable callback that
 * the orchestrator wires to the Install button.
 *
 * @license GPL-3.0-only
 */

import { useCallback, type MutableRefObject } from "react";

import { isDemoMode } from "@/lib/utils";

import { installLanDirect } from "../transports/lan-direct";
import { installLanDirectFromUrl } from "../transports/lan-direct-url";
import { resolveRelayTarget } from "../transports/resolve-lan-url";
import {
  buildGcsContributes,
  buildGcsParameters,
} from "../transports/build-install-contributions";
import { useLocalPluginInstallsStore } from "@/stores/local-plugin-installs-store";
import { fetchRegistryArchive, pinArchive } from "@/lib/plugins/archive-pin";
import { useSettingsStore } from "@/stores/settings-store";
import type { SignerKeyResolver } from "@/lib/plugins/archive-signature";
import type { InstallKickoffResult } from "../transports/types";
import type {
  InstallManifestSummary,
  InstallSource,
  InstallTargetDrone,
} from "./types";

type Stage = "pick" | "loading" | "review" | "installing" | "done" | "error";

export interface UseInstallHandlerArgs {
  manifest: InstallManifestSummary | null;
  source: InstallSource | null;
  granted: Set<string>;
  lanTarget: { url: string; apiKey: string } | null;
  /** Drone the agent half installs on, or null for a GCS-level / fleet
   * install (no drone) from the Settings → Plugins home. */
  targetDevice: InstallTargetDrone | null;
  manifestHash: string;
  onKickedOff?: (result: InstallKickoffResult) => void;
  /** Called with the outcome once the install is over. The dialog shows it, including any notice. */
  onDone: (result: InstallKickoffResult) => void;
  setStage: (stage: Stage) => void;
  setError: (error: string | null) => void;
  /** Flipped to `true` for the lifetime of the install kickoff so the
   * orchestrator's close guard can refuse Esc and the X button while
   * the request is in flight. Cleared in both success and failure
   * branches. */
  installInflightRef: MutableRefObject<boolean>;
  /** Which signers verify the archive at finalize; the dialog passes its
   * session resolver (first-party plus the target node's enrolled keys). */
  resolveKey?: SignerKeyResolver;
}

/**
 * Mint a job id for the install kickoff. The progress toast and the
 * agent both echo this id so the GCS can subscribe to job progress
 * before the upload completes.
 */
function newJobId(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Build the install-kickoff callback. Returns a stable `useCallback` so
 * the orchestrator can hand it straight to the Install button without
 * triggering ReviewStage re-renders on every parent render.
 */
export function useInstallHandler(args: UseInstallHandlerArgs) {
  const {
    manifest,
    source,
    granted,
    lanTarget,
    targetDevice,
    manifestHash,
    onKickedOff,
    onDone,
    setStage,
    setError,
    installInflightRef,
    resolveKey,
  } = args;

  return useCallback(async () => {
    if (!manifest || !source) return;
    setStage("installing");
    setError(null);
    installInflightRef.current = true;
    try {
      const jobId = newJobId();
      const grantedArr = [...granted] as ReadonlyArray<string>;

      // Demo-mode short-circuit. Avoid any real wire traffic.
      if (isDemoMode()) {
        const { mockPluginInstall } = await import(
          "@/mock/mock-plugin-install"
        );
        const demoDeviceId = targetDevice?.deviceId ?? "";
        const demoDeviceName = targetDevice?.name ?? "Mission Control";
        const ctx =
          source.kind === "file"
            ? {
                file: source.file,
                manifest,
                grantedPermissions: grantedArr,
                deviceId: demoDeviceId,
                deviceName: demoDeviceName,
              }
            : {
                // The mock helper takes a File; for registry sources we
                // fake a small placeholder so the demo flow stays
                // realistic without an actual archive on hand.
                file: new File([new Uint8Array()], "registry.adosplug"),
                manifest,
                grantedPermissions: grantedArr,
                deviceId: demoDeviceId,
                deviceName: demoDeviceName,
              };
        const result = { ...(await mockPluginInstall(ctx)), jobId };
        onKickedOff?.(result);
        installInflightRef.current = false;
        onDone(result);
        return;
      }

      const hasAgentHalf = manifest.halves.includes("agent");
      const hasGcsHalf = manifest.halves.includes("gcs");

      // The GCS half needs a place to load its bundle from on every mount:
      // the drone's agent (a hybrid installed over the LAN), or the published
      // registry archive.
      // A local file with none of those would install nothing the GCS can
      // show, so refuse before touching the drone.
      const localBundleSource =
        (hasAgentHalf && targetDevice !== null && lanTarget !== null) ||
        source.kind === "registry";
      if (hasGcsHalf && !localBundleSource) {
        throw new Error(
          hasAgentHalf
            ? "This extension's Mission Control half has nowhere to load from: connect to the drone on this network and retry."
            : "This Mission Control extension has nowhere to load from when installed from a file. Install it from the registry.",
        );
      }

      let result: InstallKickoffResult;

      if (hasAgentHalf) {
        // The agent half installs software ON a drone, so a target is
        // required. The Settings → Plugins home (no drone) routes only
        // GCS-only plugins; a hybrid is installed from a drone's tab.
        if (!targetDevice) {
          throw new Error(
            "This extension installs software on a drone. Open it from a drone's Extensions page to choose where it runs.",
          );
        }
        // A drone reached only through its ground station's radio relay is
        // installed on through the relay: each relayed request carries a
        // ticket from the ground station's per-pair secret, so the drone
        // accepts it with that ground station's authority. The relay carries
        // no WebSocket, so the install's own reply is its progress.
        const relayTarget = lanTarget ? null : resolveRelayTarget(targetDevice.deviceId);
        const agentTarget = lanTarget ?? relayTarget;
        if (source.kind === "registry") {
          // The agent fetches the archive itself, so a registry install
          // needs a direct or relayed reach to the drone.
          if (!agentTarget) {
            throw new Error(
              "Registry installs need the drone reachable on this network or through its ground station. Pair it on the LAN and retry.",
            );
          }
          result = await installLanDirectFromUrl({
            agentUrl: agentTarget.url,
            pairingKey: agentTarget.apiKey,
            url: source.url,
            expectedSha256: source.expectedSha256,
            grantedPermissions: grantedArr,
            jobId,
            pluginId: manifest.pluginId,
            pluginName: manifest.name,
            deviceId: targetDevice.deviceId,
            fromCatalog: true,
          });
        } else {
          const ctx = {
            file: source.file,
            manifest,
            grantedPermissions: grantedArr,
            deviceId: targetDevice.deviceId,
            deviceName: targetDevice.name,
          };
          if (!agentTarget) {
            throw new Error(
              "This drone is not reachable for an install. Pair it on this network and retry.",
            );
          }
          result = await installLanDirect({
            ...ctx,
            agentUrl: agentTarget.url,
            pairingKey: agentTarget.apiKey,
            jobId,
          });
        }
      } else {
        // GCS-only plugin: nothing installs on a drone, so there is no
        // agent transport. The GCS half is recorded / uploaded below.
        result = {
          jobId,
          pluginId: manifest.pluginId,
          pluginName: manifest.name,
          deviceId: targetDevice?.deviceId ?? "",
          enabledOnAgent: false,
        };
      }

      // Local-first record of a GCS-only plugin: no node holds it, so this
      // browser remembers the install and its bundle comes from the
      // published archive, hashed and signature-verified here and pinned so
      // a later mount refuses replaced bytes. A plugin with an agent half is
      // never recorded here: its node's own install list is the source of
      // truth, whoever installed it. A local-file GCS-only install has no
      // source and was refused above.
      if (hasGcsHalf && !hasAgentHalf && source.kind === "registry") {
        const gcsParameters = buildGcsParameters(manifest);
        const pin = await pinArchive(await fetchRegistryArchive(source.url), {
          expectedSha256: source.expectedSha256,
          manifestSignerId: manifest.signerId,
          resolveKey,
          allowUnsigned: useSettingsStore.getState().pluginDeveloperMode,
        });
        useLocalPluginInstallsStore.getState().record({
          pluginId: manifest.pluginId,
          deviceId: targetDevice?.deviceId ?? null,
          version: manifest.version,
          name: manifest.name,
          halves: [...manifest.halves],
          gcsContributes: buildGcsContributes(manifest),
          ...(gcsParameters ? { gcsParameters } : {}),
          grantedCaps: [...grantedArr],
          manifestHash,
          bundle: {
            kind: "archive",
            archiveUrl: source.url,
            entrypoint: manifest.gcsEntrypoint ?? "gcs/plugin.bundle.js",
            pin,
          },
          installedAt: Date.now(),
        });
      }

      onKickedOff?.(result);
      installInflightRef.current = false;
      onDone(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setStage("error");
    } finally {
      installInflightRef.current = false;
    }
  }, [
    manifest,
    source,
    granted,
    lanTarget,
    // The whole (possibly null) target — callers memoize it (or pass a
    // stable null for a GCS-level install), so the identity is stable.
    targetDevice,
    manifestHash,
    onKickedOff,
    onDone,
    setStage,
    setError,
    installInflightRef,
    resolveKey,
  ]);
}

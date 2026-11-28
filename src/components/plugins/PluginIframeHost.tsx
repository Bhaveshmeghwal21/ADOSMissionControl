"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from "react";

import {
  createPluginBridge,
  type BridgeHandler,
  type BridgeTokenValidatorOptions,
} from "@/lib/plugins/bridge";
import {
  pluginConfigKey,
  usePluginConfigCache,
} from "@/lib/plugins/config-cache";
import {
  PLUGIN_CAMERAS_EVENT,
  usePluginCameraNames,
} from "@/lib/plugins/use-plugin-camera-names";
import { deviceIdFromNodeId } from "@/lib/agent/node-id";

import { useHostThemeVars } from "./host-theme-vars";
import { liveHandlers, liveValidator, refusalLogger } from "./live-bridge-inputs";
import {
  useAgentConfigSeed,
  useAgentStateForward,
  useFrameEvent,
  type FramePush,
} from "./use-frame-event-channels";

interface PluginIframeHostProps {
  pluginId: string;
  /** Slot the iframe is mounted into. Used as a data-attribute and by handlers. */
  slot: string;
  /** Blob URL to the plugin bundle. Carries CSP headers from the host. */
  bundleUrl: string;
  /** Capability ids the plugin currently holds. */
  grantedCapabilities: ReadonlySet<string>;
  /** Method handlers; the bridge dispatches RPC calls into these. */
  handlers: Record<string, BridgeHandler>;
  /** Title for assistive tech. Defaults to pluginId. */
  title?: string;
  /** Width/height controlled by the parent slot; iframe fills its box. */
  className?: string;
  /**
   * The contribution's panel id. With {@link slot} it is passed to the bundle
   * in the frame URL's fragment (`#slot=<slot>&panel=<id>`), so one bundle
   * serving several contributions knows which one it was mounted as.
   */
  panelId?: string;
  /**
   * Optional drone id the iframe is bound to: its config is read from, and
   * its agent-published state and camera names forwarded for, this drone.
   */
  agentId?: string | null;
  /**
   * Optional token validator wired into the bridge. When set, every
   * iframe RPC envelope MUST carry a signed capability token; the
   * bridge runs the 5-check verification pipeline before dispatch.
   * Built by the parent component (e.g. via `usePluginTokenValidator`)
   * and passed through as a stable object reference for the bridge effect.
   *
   * A validator without a matching {@link token} denies every RPC with
   * `token_missing`, so the two MUST be supplied together from one mint.
   */
  tokenValidator?: BridgeTokenValidatorOptions;
  /**
   * The minted capability token for this (plugin, node) pair. Published
   * into the iframe as a `capability.token` event on load and on every
   * change, which is how the plugin SDK learns the value it must stamp
   * onto each RPC envelope. `null` while a mint is in flight.
   *
   * This is the delivery half of {@link tokenValidator}: the bridge
   * verifies `env.token`, and nothing else in the host tells the iframe
   * what that value is.
   */
  token?: string | null;
  /**
   * Optional one-way host event streamed into the iframe as a bridge
   * `event` whenever its identity changes — the same mechanism theme
   * vars use, generalized. The slot owner (e.g. the video overlay host)
   * supplies the latest payload; the host re-posts it on iframe load and
   * on every change. Events are not capability-gated.
   */
  hostEvent?: {
    method: string;
    capability: string;
    args: unknown;
  };
}

/**
 * The frame URL: the bundle URL plus, when the contribution has a panel id,
 * a fragment naming the slot and panel. A fragment never reaches the
 * bundle's fetch, so the blob URL loads unchanged.
 */
export function frameSrc(bundleUrl: string, slot: string, panelId?: string): string {
  if (!panelId) return bundleUrl;
  return `${bundleUrl}#slot=${encodeURIComponent(slot)}&panel=${encodeURIComponent(panelId)}`;
}

/**
 * Sandboxed plugin iframe.
 *
 * The iframe runs in `sandbox="allow-scripts"` (no allow-same-origin) so the
 * bundle has a null origin and cannot read the host's storage, carries an empty
 * `allow` so no Permissions-Policy feature is delegated to it, and loads a
 * document that declares the `plugins/iframe-csp` policy — `default-src 'none'`
 * with `connect-src 'none'`, so it cannot open a network connection. Every I/O
 * round-trips through the postMessage bridge where the host enforces capability
 * checks.
 *
 * The network half is load-bearing and non-obvious: the frame's `src` is a
 * `blob:` URL, and a blob document inherits its creator's CSP. The app's own
 * policy must allow bare `http:`/`ws:` to reach LAN agents at arbitrary
 * RFC1918 addresses, so inheritance alone would give a sandboxed plugin full
 * outbound reach. The in-document policy injected by `buildIframeHtml` /
 * `ensurePluginFrameCsp` is what closes that.
 *
 * Capability tokens are one-way (host -> iframe) via `capability.token`, and
 * theming via `theme.changed`, both on the bridge's event channel. Plugins
 * subscribe to the theme via `ctx.theme.onChange(...)`.
 *
 * The iframe has no pause/resume protocol: a drone switch or tab switch
 * unmounts it. Before teardown the host posts `{ type: "unmount" }` into the
 * frame and, where the browser can move a frame without reloading it
 * (`moveBefore`), keeps the document alive for {@link UNMOUNT_GRACE_MS} so
 * the plugin's unmount hook can run. A plugin still persists anything it
 * needs as it goes: the grace window is best-effort.
 *
 * Every RPC the bridge refuses is logged once per (reason, method) for the
 * iframe's lifetime, so a plugin failing its calls leaves a trace without
 * flooding the console. Messages from other frames are not this plugin's
 * doing and are not logged.
 */
export function PluginIframeHost({
  pluginId,
  slot,
  panelId,
  bundleUrl,
  grantedCapabilities,
  handlers,
  title,
  className,
  agentId,
  tokenValidator,
  token,
  hostEvent,
}: PluginIframeHostProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const hasBundle = Boolean(bundleUrl);

  // The iframe is created imperatively (not as a JSX child) so that on
  // unmount it can be moved out of React's tree and outlive it for the grace
  // window. Layout effects run before every passive effect below, so the
  // bridge and the event channels always see the element.
  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const iframe = document.createElement("iframe");
    iframe.setAttribute("sandbox", "allow-scripts");
    // No delegated permissions: an empty `allow` denies every
    // Permissions-Policy-gated feature (camera, microphone, geolocation,
    // usb, serial, …) to the frame regardless of what the page holds.
    iframe.setAttribute("allow", "");
    // The frame must not leak the operator's URL (which carries node ids)
    // to anything it references.
    iframe.setAttribute("referrerpolicy", "no-referrer");
    // The frame document declares `color-scheme: dark light`. A browser paints
    // an embedded document opaque whenever its colour scheme differs from the
    // iframe element's, so without the same declaration here a transparent
    // overlay plugin (the `map.overlay` slot) blanked the map underneath it.
    iframe.style.colorScheme = "dark light";
    container.appendChild(iframe);
    iframeRef.current = iframe;
    return () => {
      iframeRef.current = null;
      retireIframe(iframe);
    };
  }, [hasBundle]);

  useLayoutEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    const src = frameSrc(bundleUrl, slot, panelId);
    // Re-assigning an identical src would reload the frame.
    if (iframe.getAttribute("src") !== src) iframe.setAttribute("src", src);
    iframe.title = title ?? pluginId;
    iframe.className = className ?? "";
    iframe.dataset.pluginId = pluginId;
    iframe.dataset.slot = slot;
    if (agentId) iframe.dataset.agentId = agentId;
    else delete iframe.dataset.agentId;
  }, [hasBundle, bundleUrl, title, pluginId, className, slot, panelId, agentId]);

  const themeVars = useHostThemeVars();

  // Refs hold the latest handler set + cap set so the bridge
  // effect can stay attached across parent re-renders even when the
  // parent passes fresh object identities. Without this, every render
  // would dispose-and-recreate the bridge, dropping in-flight RPC.
  // The refs are refreshed in a layout effect after each commit.
  const handlersRef = useRef(handlers);
  const capsRef = useRef(grantedCapabilities);
  // The validator also lives behind a ref so token-refresh callbacks
  // and updated secret resolvers take effect without tearing down the
  // bridge. The bridge sees a stable wrapper that delegates to the
  // ref's `current` on every dispatch.
  const validatorRef = useRef<BridgeTokenValidatorOptions | undefined>(
    tokenValidator,
  );
  useLayoutEffect(() => {
    handlersRef.current = handlers;
    capsRef.current = grantedCapabilities;
    validatorRef.current = tokenValidator;
  });
  // Bridge effect keys only on whether a validator is configured. The
  // validator's internals (resolver function identity, onTokenExpired
  // closure) can change every render without forcing a rebuild because
  // the wrapper below reads them through `validatorRef.current`.
  const validatorEnabled = tokenValidator !== undefined;

  // The frame bridge's `pushEvent`. Every host event below goes out through
  // it, read at send time so a rebuilt bridge takes over.
  const pushEventRef = useRef<FramePush | null>(null);
  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    const bridge = createPluginBridge({
      pluginId,
      // The live getter form lets grant/revoke take effect without
      // re-mounting the bridge.
      grantedCapabilities: () => capsRef.current,
      iframe,
      handlers: liveHandlers(handlersRef),
      onSecurityEvent: refusalLogger(pluginId),
      tokenValidator: validatorEnabled ? liveValidator(validatorRef) : undefined,
    });
    pushEventRef.current = bridge.pushEvent;
    return () => {
      pushEventRef.current = null;
      bridge.dispose();
    };
  }, [pluginId, validatorEnabled]);
  const push = useCallback<FramePush>(
    (method, capability, args) => pushEventRef.current?.(method, capability, args),
    [],
  );

  // Theme vars, on load and on every change.
  const themeEvent = useMemo(
    () => (themeVars ? { method: "theme.changed", capability: "theme.useTheme", args: themeVars } : null),
    [themeVars],
  );
  useFrameEvent(iframeRef, push, themeEvent);

  // The minted capability token. The bridge verifies `env.token` on every RPC
  // but never tells the iframe what that value is; without this event a
  // validated iframe's every call is answered `capability_denied:token_missing`.
  // The load re-post covers the mint resolving before the document is ready;
  // the change re-post covers a refresh after a verifier-side expiry.
  const tokenEvent = useMemo(
    () => (token ? { method: "capability.token", capability: "", args: { token } } : null),
    [token],
  );
  useFrameEvent(iframeRef, push, tokenEvent);

  // The plugin's per-drone config (the agent's read-back plus every value
  // written since, from the plugin itself, the native parameter panel or the
  // Skill Bar) as a `config.changed` event, so the plugin's UI reflects a
  // setting changed anywhere. The SDK's `ctx.config.onChange` listens for it.
  useAgentConfigSeed(agentId, pluginId);
  const knownConfig = usePluginConfigCache((s) =>
    agentId ? s.values[pluginConfigKey(agentId, pluginId)] : undefined,
  );
  const configEvent = useMemo(
    () => (knownConfig ? { method: "config.changed", capability: "", args: knownConfig } : null),
    [knownConfig],
  );
  useFrameEvent(iframeRef, push, configEvent);

  useAgentStateForward(iframeRef, push, pluginId, agentId);

  // The node's camera display names, so a plugin that holds a camera by id
  // can show the operator's name for it; nothing is sent while the roster is
  // unknown.
  const cameraNames = usePluginCameraNames(
    agentId ? (deviceIdFromNodeId(agentId) ?? agentId) : null,
  );
  const camerasEvent = useMemo(
    () => (cameraNames ? { method: PLUGIN_CAMERAS_EVENT, capability: "", args: cameraNames } : null),
    [cameraNames],
  );
  useFrameEvent(iframeRef, push, camerasEvent);

  // The latest host event (e.g. video-overlay host props), so an overlay that
  // mounts mid-stream still receives the current payload. One-way and not
  // capability-gated, like the theme channel.
  useFrameEvent(iframeRef, push, hostEvent);

  // An empty bundle URL would render `<iframe src="">`, which loads nothing and
  // trips the `frame-src` CSP ("Framing '' violates ..."). A plugin with no
  // resolvable bundle has nothing to show, so render nothing instead.
  if (!bundleUrl) return null;

  // `display: contents` keeps the parent slot sizing the iframe directly.
  return <div ref={containerRef} style={{ display: "contents" }} />;
}

/** How long a retired plugin frame stays alive after `unmount` is posted. */
export const UNMOUNT_GRACE_MS = 500;

let parkingLot: HTMLDivElement | null = null;

/** Off-screen holder for frames inside their unmount grace window. */
function getParkingLot(): HTMLDivElement {
  if (!parkingLot || !parkingLot.isConnected) {
    parkingLot = document.createElement("div");
    parkingLot.setAttribute("aria-hidden", "true");
    parkingLot.dataset.pluginParking = "true";
    parkingLot.style.cssText =
      "position:fixed;left:0;top:0;width:0;height:0;overflow:hidden;pointer-events:none;";
    document.body.appendChild(parkingLot);
  }
  return parkingLot;
}

type MovableParent = HTMLElement & {
  moveBefore?: (node: Node, child: Node | null) => void;
};

/**
 * Tell the plugin it is being torn down, then keep its document alive for the
 * grace window. Only `moveBefore` moves a frame without reloading it; where it
 * is missing the frame goes with its React parent right away.
 */
function retireIframe(iframe: HTMLIFrameElement): void {
  iframe.contentWindow?.postMessage({ type: "unmount" }, "*");
  const lot: MovableParent = getParkingLot();
  if (typeof lot.moveBefore !== "function") return;
  try {
    lot.moveBefore(iframe, null);
  } catch {
    return;
  }
  setTimeout(() => iframe.remove(), UNMOUNT_GRACE_MS);
}

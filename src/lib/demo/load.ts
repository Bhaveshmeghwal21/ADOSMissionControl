/**
 * @module lib/demo/load
 * @description The one door from always-on code into the demo tree. Each
 * entry is a dynamic `import()`, so `src/mock/` lands in chunks of its own
 * that a real session never fetches; nothing outside `src/mock`, this folder
 * and tests imports `@/mock` statically (ESLint `no-restricted-imports`).
 * A module loads once and is then also readable synchronously through
 * {@link peekDemo}, which is what {@link useDemoModule} renders from.
 * @license GPL-3.0-only
 */

import { useEffect, useSyncExternalStore } from "react";

const loaders = {
  drones: () => import("@/mock/drones"),
  plugins: () => import("@/mock/mock-plugins"),
  pluginSkills: () => import("@/mock/mock-plugin-skills"),
  followMe: () => import("@/mock/mock-follow-me"),
  extensionPages: () => import("@/mock/mock-extension-pages"),
  extensionLocales: () => import("@/mock/extension-locales"),
  groundStationSeed: () => import("@/mock/demo-seed/ground-station"),
  groundStationUplink: () => import("@/mock/ground-station-uplink"),
  fcSetup: () => import("@/mock/mock-fc-setup"),
  visionClient: () => import("@/mock/mock-vision-client"),
  provider: () => import("@/mock/demo-provider"),
  registryGrid: () => import("@/mock/demo-registry-grid"),
};

/** The demo modules reachable through {@link loadDemo}, by key. */
export type DemoModules = { [K in keyof typeof loaders]: Awaited<ReturnType<(typeof loaders)[K]>> };
export type DemoModuleKey = keyof DemoModules;

const pending = new Map<DemoModuleKey, Promise<unknown>>();
const loaded = new Map<DemoModuleKey, unknown>();
const listeners = new Set<() => void>();

/** Load a demo module (once; later calls share the same promise). */
export function loadDemo<K extends DemoModuleKey>(key: K): Promise<DemoModules[K]> {
  let promise = pending.get(key);
  if (!promise) {
    promise = loaders[key]().then((mod) => {
      loaded.set(key, mod);
      for (const notify of listeners) notify();
      return mod;
    });
    pending.set(key, promise);
  }
  return promise as Promise<DemoModules[K]>;
}

/** A demo module that has already loaded, or null. */
export function peekDemo<K extends DemoModuleKey>(key: K): DemoModules[K] | null {
  return (loaded.get(key) as DemoModules[K] | undefined) ?? null;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * A demo module for rendering while `enabled` (the caller's demo-mode flag,
 * normally `useDemoMode()`): null when disabled, on the server and until the
 * module has loaded; the component re-renders once it has.
 */
export function useDemoModule<K extends DemoModuleKey>(key: K, enabled: boolean): DemoModules[K] | null {
  useEffect(() => {
    if (enabled) void loadDemo(key);
  }, [enabled, key]);
  return useSyncExternalStore(
    subscribe,
    () => (enabled ? peekDemo(key) : null),
    () => null,
  );
}

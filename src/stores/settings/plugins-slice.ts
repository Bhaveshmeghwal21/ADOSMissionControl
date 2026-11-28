/**
 * Plugins slice for the persisted settings store. Owns extension install
 * policy: Developer mode, which lets an unsigned archive install.
 *
 * @license GPL-3.0-only
 */

import type { SettingsSliceFactory, SettingsStoreState } from "./types";

export const pluginsDefaults: Partial<SettingsStoreState> = {
  pluginDeveloperMode: false,
};

export const createPluginsActions: SettingsSliceFactory<
  Pick<SettingsStoreState, "setPluginDeveloperMode">
> = (set) => ({
  setPluginDeveloperMode: (pluginDeveloperMode) => set({ pluginDeveloperMode }),
});

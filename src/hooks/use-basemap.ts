/**
 * @module use-basemap
 * @description The basemap the operator picked, resolved once for every map
 * surface: the settings source, the operator's custom tile server, and the
 * paired ground station's field tile pack. Leaflet maps render it through
 * `BasemapLayer`; imperative maps (Leaflet without react-leaflet, Cesium)
 * take a raster provider from {@link rasterBasemap}.
 * @license GPL-3.0-only
 */

"use client";

import { useMemo } from "react";
import type { TileLayerOptions } from "leaflet";
import { useSettingsStore, type MapTileSource } from "@/stores/settings-store";
import {
  TILE_PROVIDERS,
  fieldPackProvider,
  rasterZoomOptions,
  resolveBasemap,
  type TileProvider,
} from "@/lib/tile-math";
import { useFieldTilePacks } from "@/hooks/use-field-tile-packs";
import { activeFieldPack, useFieldPackStore } from "@/stores/field-pack-store";
import type { FieldTilePack } from "@/lib/agent/field-tile-packs";

export interface Basemap {
  /** The source id selected in settings. */
  source: MapTileSource;
  /** The provider that source resolves to (custom, field pack or catalog). */
  provider: TileProvider;
  /**
   * Request raster tiles with `crossOrigin="anonymous"` so the service worker
   * gets a readable response it may cache. False for an operator-supplied
   * server, which usually sends no CORS header: an `anonymous` <img> then
   * fails to load at all.
   */
  crossOrigin: boolean;
  /** `X-ADOS-Key` auth for tiles a paired ground agent serves; null otherwise. */
  auth: { authBaseUrl: string; apiKey: string } | null;
  /** The field pack in use, or null when no ground station serves one. */
  fieldPack: FieldTilePack | null;
  /** Every usable pack the paired ground station serves. */
  usablePacks: FieldTilePack[];
  /** True while a field pack is reachable, so pickers may offer it. */
  fieldPackOffered: boolean;
}

export function useBasemap(): Basemap {
  const source = useSettingsStore((s) => s.mapTileSource);
  const customTileUrl = useSettingsStore((s) => s.customTileUrl);
  const customTileMaxZoom = useSettingsStore((s) => s.customTileMaxZoom);
  const customTileAttribution = useSettingsStore((s) => s.customTileAttribution);
  // A paired ground station's tile pack is offered only while one is usable.
  const fieldSource = useFieldTilePacks();
  const selectedPack = useFieldPackStore((s) => s.selectedPack);

  return useMemo(() => {
    const fieldPack = activeFieldPack(fieldSource, selectedPack);
    const fieldProvider = fieldSource && fieldPack ? fieldPackProvider(fieldSource.baseUrl, fieldPack) : null;
    const provider = resolveBasemap(
      source,
      { url: customTileUrl, maxZoom: customTileMaxZoom, attribution: customTileAttribution },
      fieldProvider,
    );
    return {
      source,
      provider,
      crossOrigin: source !== "custom",
      auth:
        source === "field-pack" && fieldProvider && fieldSource
          ? { authBaseUrl: fieldSource.baseUrl, apiKey: fieldSource.apiKey }
          : null,
      fieldPack,
      usablePacks: fieldSource?.packs.filter((p) => p.usable) ?? [],
      fieldPackOffered: fieldProvider !== null,
    };
  }, [source, customTileUrl, customTileMaxZoom, customTileAttribution, fieldSource, selectedPack]);
}

/**
 * The raster provider for a surface that cannot draw vector tiles (an
 * imperative Leaflet map with no react-leaflet context, or Cesium). A vector
 * basemap (streets, field pack) falls back to the raster dark basemap.
 */
export function rasterBasemap(basemap: Basemap): { provider: TileProvider; crossOrigin: boolean } {
  return basemap.provider.kind === "raster"
    ? { provider: basemap.provider, crossOrigin: basemap.crossOrigin }
    : { provider: TILE_PROVIDERS.dark, crossOrigin: true };
}

/** Leaflet tile layer options for a raster provider. */
export function rasterLayerOptions(provider: TileProvider, crossOrigin: boolean): TileLayerOptions {
  const subdomains = provider.subdomains.join("");
  return {
    attribution: provider.attribution,
    // `maxZoom` is the server's depth: deeper zooms stretch its last tiles.
    ...rasterZoomOptions(provider.maxZoom),
    crossOrigin,
    // Leaflet's default `abc` would leave a four-shard CDN's `d` unused.
    ...(subdomains ? { subdomains } : {}),
  };
}

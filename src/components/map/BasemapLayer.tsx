/**
 * @module BasemapLayer
 * @description The operator's chosen basemap inside a react-leaflet map, with
 * no controls: raster tiles through Leaflet, vector tiles (streets, a ground
 * station's field pack) through MapLibre. Every Leaflet map renders this
 * instead of a hard-wired tile layer, so the basemap setting and an offline
 * field pack reach them all.
 * @license GPL-3.0-only
 */

"use client";

import { useEffect } from "react";
import { useMap } from "react-leaflet";
import L from "leaflet";
import { useBasemap, rasterLayerOptions, type Basemap } from "@/hooks/use-basemap";
import type { TileProvider } from "@/lib/tile-math";
import { useTileHealthStore } from "@/stores/tile-health-store";
import { VectorBasemapLayer } from "./VectorBasemapLayer";

interface ManagedTileLayerProps {
  provider: TileProvider;
  crossOrigin: boolean;
}

/** Tile layer rebuilt whenever the source changes, so each source brings its
 *  own maxZoom and attribution rather than inheriting the first one's. */
function ManagedTileLayer({ provider, crossOrigin }: ManagedTileLayerProps) {
  const map = useMap();
  const { url, attribution, maxZoom } = provider;
  const subdomainKey = provider.subdomains.join("");

  useEffect(() => {
    useTileHealthStore.getState().observe(url);
    const layer = L.tileLayer(url, rasterLayerOptions(provider, crossOrigin));
    try {
      layer.addTo(map);
      layer.on("tileload", () => useTileHealthStore.getState().recordLoad());
      layer.on("tileerror", (e) => {
        const tile = (e as L.TileEvent).tile as HTMLImageElement | undefined;
        useTileHealthStore.getState().recordError(tile?.src ?? null);
      });
    } catch (err) {
      console.warn("[BasemapLayer] skipped stale map layer attach", err);
      return;
    }
    return () => {
      try {
        map.removeLayer(layer);
      } catch {
        /* map may already be destroyed during dev reconnect */
      }
    };
    // `provider` is rebuilt per render; its fields are the real inputs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, url, attribution, maxZoom, subdomainKey, crossOrigin]);

  return null;
}

interface BasemapLayerProps {
  /** An already-resolved basemap; resolved here when omitted. */
  basemap?: Basemap;
}

function ResolvedBasemapLayer({ basemap }: { basemap: Basemap }) {
  const { provider } = basemap;
  if (provider.kind === "vector") {
    return (
      <VectorBasemapLayer
        url={provider.url}
        attribution={provider.attribution}
        maxZoom={provider.maxZoom}
        flavor={provider.flavor ?? "dark"}
        {...(basemap.auth ?? {})}
      />
    );
  }
  return <ManagedTileLayer provider={provider} crossOrigin={basemap.crossOrigin} />;
}

function SelfResolvedBasemapLayer() {
  return <ResolvedBasemapLayer basemap={useBasemap()} />;
}

export function BasemapLayer({ basemap }: BasemapLayerProps) {
  return basemap ? <ResolvedBasemapLayer basemap={basemap} /> : <SelfResolvedBasemapLayer />;
}

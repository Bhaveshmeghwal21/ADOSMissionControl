/**
 * @module FitToBounds
 * @description Fits the enclosing react-leaflet map to `bounds` whenever they
 * change; a null `bounds` leaves the view alone.
 * @license GPL-3.0-only
 */

"use client";

import { useEffect } from "react";
import { useMap } from "react-leaflet";
import type L from "leaflet";

interface FitToBoundsProps {
  bounds: L.LatLngBoundsExpression | null;
  /** Pixel padding on every side. */
  padding?: number;
  /** Deepest zoom the fit may pick, so one point does not zoom to the max. */
  maxZoom?: number;
}

export function FitToBounds({ bounds, padding = 20, maxZoom = 17 }: FitToBoundsProps) {
  const map = useMap();
  useEffect(() => {
    if (bounds) map.fitBounds(bounds, { padding: [padding, padding], maxZoom });
  }, [bounds, map, padding, maxZoom]);
  return null;
}

"use client";

/**
 * N-flight map overlay — renders 2–5 flight paths with color cycling.
 *
 * Dynamic-imported with `ssr: false`. Extends CompareMapInner to N flights.
 *
 * @license GPL-3.0-only
 */

import { useMemo } from "react";
import { MapContainer, Polyline, Marker } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { FlightRecord } from "@/lib/types";
import { BasemapLayer } from "@/components/map/BasemapLayer";
import { FitToBounds } from "@/components/map/FitToBounds";
import { CHART_SURFACE, SERIES_COLORS } from "@/lib/theme/chart-palette";

function makeIcon(color: string, round: boolean): L.DivIcon {
  return L.divIcon({
    className: "",
    html: `<div style="background:${color};width:10px;height:10px;${round ? "border-radius:50%;" : ""}border:2px solid ${CHART_SURFACE}"></div>`,
    iconSize: [10, 10],
    iconAnchor: [5, 5],
  });
}

interface OverlayMapInnerProps {
  records: FlightRecord[];
}

export default function OverlayMapInner({ records }: OverlayMapInnerProps) {
  const paths = useMemo(
    () => records.map((r) => r.path ?? []),
    [records],
  );

  const bounds = useMemo<L.LatLngBoundsExpression | null>(() => {
    const all = paths.flat();
    return all.length >= 2 ? all : null;
  }, [paths]);

  const center: [number, number] = paths[0]?.[0] ?? [0, 0];

  return (
    <div className="h-[360px] w-full overflow-hidden rounded border border-border-default">
      <MapContainer center={center} zoom={15} scrollWheelZoom className="h-full w-full bg-bg-tertiary">
        <BasemapLayer />
        {records.map((r, i) => {
          const color = SERIES_COLORS[i % SERIES_COLORS.length];
          const path = r.path ?? [];
          return (
            <span key={r.id}>
              {path.length >= 2 && (
                <Polyline positions={path} pathOptions={{ color, weight: 3, opacity: 0.85 }} />
              )}
              {r.takeoffLat !== undefined && r.takeoffLon !== undefined && (
                <Marker position={[r.takeoffLat, r.takeoffLon]} icon={makeIcon(color, true)} />
              )}
              {r.landingLat !== undefined && r.landingLon !== undefined && (
                <Marker position={[r.landingLat, r.landingLon]} icon={makeIcon(color, false)} />
              )}
            </span>
          );
        })}
        <FitToBounds bounds={bounds} />
      </MapContainer>
    </div>
  );
}

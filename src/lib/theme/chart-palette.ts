/**
 * @module theme/chart-palette
 * @description Chart colours for every chart in the app, expressed as theme
 * CSS variables so each chart follows the active theme. SVG presentation
 * attributes, recharts style props, Leaflet paths and inline styles accept
 * `var(...)` directly; a canvas chart (uPlot) cannot, so it resolves each
 * colour through {@link resolveChartColor} when it builds its options.
 * @license GPL-3.0-only
 */

import type { CSSProperties } from "react";

/**
 * Distinct series colours in series order (`--chart-series-1..10` in
 * globals.css): compared flights, overlaid tracks, custom-chart traces.
 */
export const SERIES_COLORS = [
  "var(--chart-series-1)",
  "var(--chart-series-2)",
  "var(--chart-series-3)",
  "var(--chart-series-4)",
  "var(--chart-series-5)",
  "var(--chart-series-6)",
  "var(--chart-series-7)",
  "var(--chart-series-8)",
  "var(--chart-series-9)",
  "var(--chart-series-10)",
] as const;

/** Per-axis series colours: roll/x, pitch/y, yaw/z. */
export const AXIS_COLORS = {
  roll: "var(--color-accent-primary)",
  pitch: "var(--color-status-success)",
  yaw: "var(--color-status-warning)",
} as const;

export const XYZ_COLORS = {
  x: AXIS_COLORS.roll,
  y: AXIS_COLORS.pitch,
  z: AXIS_COLORS.yaw,
} as const;

/** Distinct series colours for per-motor traces (up to eight motors). */
export const MOTOR_COLORS = [
  "var(--color-accent-primary)",
  "var(--color-status-success)",
  "var(--color-status-warning)",
  "var(--color-status-error)",
  "var(--chart-series-2)",
  "var(--color-status-serious)",
  "var(--color-gcs-hud-green)",
  "var(--color-text-secondary)",
] as const;

export const CHART_GRID = "var(--color-border-default)";
export const CHART_TICK = "var(--color-text-tertiary)";
export const CHART_LABEL = "var(--color-text-secondary)";
export const CHART_WARNING = "var(--color-status-warning)";
export const CHART_ERROR = "var(--color-status-error)";
export const CHART_SUCCESS = "var(--color-status-success)";
/** Neutral line for a path that is not itself a series (a step trace). */
export const CHART_NEUTRAL = "var(--color-text-tertiary)";
/** The surface a chart sits on, for marker outlines that must read against it. */
export const CHART_SURFACE = "var(--color-bg-primary)";

export const CHART_TOOLTIP_STYLE: CSSProperties = {
  backgroundColor: "var(--color-bg-secondary)",
  border: "1px solid var(--color-border-default)",
  borderRadius: 0,
  fontSize: 11,
};

export const CHART_TOOLTIP_LABEL_STYLE: CSSProperties = { color: CHART_LABEL };

/** A lighter tint of a series colour, used for the "desired" trace beside the measured one. */
export function tint(color: string): string {
  return `color-mix(in srgb, ${color} 60%, var(--color-text-primary))`;
}

/** The same colour at `alpha` opacity, for area fills under a series. */
export function withAlpha(color: string, alpha: number): string {
  return `color-mix(in srgb, ${color} ${Math.round(alpha * 100)}%, transparent)`;
}

/**
 * The computed `rgb()`/`rgba()` form of a CSS colour (a `var(...)`,
 * `color-mix(...)` or literal), for a canvas that cannot read CSS variables.
 * Resolved against the document root, so it follows the active theme at the
 * time of the call. Without a DOM it returns the input unchanged.
 */
export function resolveChartColor(color: string): string {
  if (typeof document === "undefined" || !document.body) return color;
  const probe = document.createElement("span");
  probe.style.display = "none";
  probe.style.color = color;
  document.body.appendChild(probe);
  const resolved = getComputedStyle(probe).color;
  probe.remove();
  return resolved || color;
}

"use client";

/**
 * @module ui/qr-code
 * @description A QR code for a link the operator scans from another device
 * (a phone, a second laptop). Renders an SVG on a white tile so it scans in
 * both themes.
 * @license GPL-3.0-only
 */

import { QRCodeSVG } from "qrcode.react";
import { cn } from "@/lib/utils";

interface QrCodeProps {
  value: string;
  /** Accessible name; the encoded link is not read out. */
  label: string;
  size?: number;
  className?: string;
}

export function QrCode({ value, label, size = 160, className }: QrCodeProps) {
  return (
    <div
      className={cn("inline-flex rounded-md bg-white p-2", className)}
      role="img"
      aria-label={label}
    >
      <QRCodeSVG value={value} size={size} level="M" aria-hidden="true" />
    </div>
  );
}

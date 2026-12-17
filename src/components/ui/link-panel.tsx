"use client";

/**
 * @module ui/link-panel
 * @description A link the operator takes to another device or tab: the link in
 * mono text, Copy, an optional Open, and a QR code for a phone camera.
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Check, Copy, ExternalLink } from "lucide-react";
import { Button } from "./button";
import { QrCode } from "./qr-code";

interface LinkPanelProps {
  url: string;
  /** Show the Open button (off for links that only make sense elsewhere). */
  openable?: boolean;
  /** Render the QR code below the link. */
  qr?: boolean;
}

export function LinkPanel({ url, openable = true, qr = true }: LinkPanelProps) {
  const t = useTranslations("linkPanel");
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable: the link stays selectable.
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <code className="select-all break-all rounded border border-border-default bg-bg-tertiary px-2 py-1.5 font-mono text-xs text-text-primary">
        {url}
      </code>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          size="sm"
          icon={copied ? <Check size={14} /> : <Copy size={14} />}
          onClick={copy}
        >
          {copied ? t("copied") : t("copy")}
        </Button>
        {openable ? (
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded border border-border-default px-2.5 py-1 text-xs text-text-primary hover:bg-bg-tertiary"
          >
            <ExternalLink size={14} aria-hidden="true" />
            {t("open")}
          </a>
        ) : null}
      </div>
      {qr ? <QrCode value={url} label={t("qrLabel")} className="self-start" /> : null}
    </div>
  );
}

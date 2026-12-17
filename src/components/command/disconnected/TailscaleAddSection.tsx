"use client";

/**
 * @module disconnected/TailscaleAddSection
 * @description The "Tailscale" tab of Add a node: paste the HTTPS address a
 * node publishes on the operator's tailnet, with the three steps that get it
 * there and a note on the browser's local-network permission prompt.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Network } from "lucide-react";
import { ProbeField } from "./LanAddSection";

export const TAILNET_URL_PLACEHOLDER = "https://drone-1.example-tailnet.ts.net";

interface TailscaleAddSectionProps {
  input: string;
  onInput: (value: string) => void;
  probing: boolean;
  onProbe: (target: string) => void;
}

export function TailscaleAddSection({
  input,
  onInput,
  probing,
  onProbe,
}: TailscaleAddSectionProps) {
  const t = useTranslations("command.addNode.tailscale");

  return (
    <div className="p-5 bg-bg-secondary border border-border-default rounded-lg space-y-3">
      <div className="flex items-center gap-2">
        <div className="w-8 h-8 rounded-full bg-accent-primary/10 flex items-center justify-center">
          <Network size={14} className="text-accent-primary" />
        </div>
        <div className="flex-1">
          <p className="text-sm font-medium text-text-primary">{t("title")}</p>
          <p className="text-[10px] text-text-tertiary">{t("subtitle")}</p>
        </div>
      </div>

      <ol className="list-decimal space-y-1 pl-4 text-[11px] text-text-secondary leading-relaxed">
        <li>{t("step1")}</li>
        <li>{t("step2")}</li>
        <li>{t("step3")}</li>
      </ol>

      <ProbeField
        value={input}
        onChange={onInput}
        onProbe={onProbe}
        probing={probing}
        placeholder={TAILNET_URL_PLACEHOLDER}
        label={t("urlLabel")}
      />

      <p className="text-[10px] text-text-tertiary leading-relaxed">{t("permissionNote")}</p>
    </div>
  );
}

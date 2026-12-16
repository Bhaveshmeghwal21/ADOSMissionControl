"use client";

/**
 * @module disconnected/LanAddSection
 * @description The "On this network" tab of Add a node: nodes found on the
 * network, then one field that takes a hostname, IP or URL.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Loader2, Plus, Search } from "lucide-react";
import { usePairingStore } from "@/stores/pairing-store";
import { DiscoveredAgentsList } from "./DiscoveredAgentsList";

interface LanAddSectionProps {
  input: string;
  onInput: (value: string) => void;
  probing: boolean;
  onProbe: (target: string) => void;
}

export function LanAddSection({ input, onInput, probing, onProbe }: LanAddSectionProps) {
  const t = useTranslations("command.addNode");
  const discoveredAgents = usePairingStore((s) => s.discoveredAgents);

  function handleDiscoveredSelect(agent: {
    mdnsHost?: string;
    localIp?: string;
    name: string;
  }) {
    // Aim at the address that PROVED reachable. `localIp` is set by the
    // discovery proxy only after a successful server-side resolve, so it is
    // evidence; `mdnsHost` is whatever the agent says its own name is, which
    // the browser may not be able to resolve at all.
    const target = agent.localIp || agent.mdnsHost;
    if (!target) return;
    onInput(target);
    onProbe(target);
  }

  return (
    <div className="space-y-4">
      {discoveredAgents.length > 0 && (
        <DiscoveredAgentsList agents={discoveredAgents} onSelect={handleDiscoveredSelect} />
      )}

      <div className="p-5 bg-bg-secondary border border-border-default rounded-lg space-y-3">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-full bg-accent-primary/10 flex items-center justify-center">
            <Plus size={14} className="text-accent-primary" />
          </div>
          <div className="flex-1">
            <p className="text-sm font-medium text-text-primary">{t("addNodeTitle")}</p>
            <p className="text-[10px] text-text-tertiary">{t("addNodeSubtitle")}</p>
          </div>
        </div>

        <ProbeField
          value={input}
          onChange={onInput}
          onProbe={onProbe}
          probing={probing}
          placeholder={t("addNodePlaceholder")}
        />

        <p className="text-[10px] text-text-tertiary leading-relaxed">{t("addNodeHint")}</p>
      </div>
    </div>
  );
}

/** A target field plus its Pair button; Enter probes too. Shared by the
 * network and Tailscale tabs. */
export function ProbeField({
  value,
  onChange,
  onProbe,
  probing,
  placeholder,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  onProbe: (target: string) => void;
  probing: boolean;
  placeholder: string;
  label?: string;
}) {
  const t = useTranslations("command.addNode");
  return (
    <div className="flex items-center gap-2">
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            onProbe(value);
          }
        }}
        placeholder={placeholder}
        aria-label={label}
        disabled={probing}
        autoCapitalize="off"
        autoComplete="off"
        spellCheck={false}
        autoFocus
        className="flex-1 px-3 py-2 bg-bg-primary border border-border-default rounded text-sm text-text-primary placeholder:text-text-tertiary focus:outline-none focus:border-accent-primary disabled:opacity-50"
      />
      <button
        onClick={() => onProbe(value)}
        disabled={probing || !value.trim()}
        className="px-3 py-2 text-xs font-medium bg-accent-primary text-accent-foreground rounded hover:bg-accent-primary/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-1.5"
      >
        {probing ? (
          <>
            <Loader2 size={12} className="animate-spin" />
            {t("probingButton")}
          </>
        ) : (
          <>
            <Search size={12} />
            {t("pairButton")}
          </>
        )}
      </button>
    </div>
  );
}

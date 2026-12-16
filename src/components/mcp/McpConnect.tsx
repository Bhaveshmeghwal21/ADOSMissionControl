/**
 * @module components/mcp/McpConnect
 * @description The Connect section: the one-time server install plus the
 * guided local wizard that points the server at a drone with the drone's own
 * pairing key. A drone on the operator's tailnet is reached the same way, at
 * its `.ts.net` address.
 * @license GPL-3.0-only
 */

"use client";

import { useState, useRef, useEffect } from "react";
import { useTranslations } from "next-intl";
import { Copy, Check, Rocket } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useMcpTabStore } from "@/stores/mcp-tab-store";
import { cloneAndBuildRecipe, dockerPullRecipe } from "./mcp-shared";
import { McpRuntimeToggle } from "./McpRuntimeToggle";

export function McpConnect() {
  const t = useTranslations("mcp");
  const openWizard = useMcpTabStore((s) => s.openWizard);
  const runtime = useMcpTabStore((s) => s.runtime);
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard unavailable — the text stays selectable */
    }
  }

  const block = (label: string, text: string) => (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-medium text-text-secondary">{label}</span>
      <div className="flex items-start gap-2">
        <pre className="flex-1 overflow-x-auto rounded-md border border-border-default bg-bg-tertiary p-3 font-mono text-xs text-text-primary">
          {text}
        </pre>
        <Button
          variant="secondary"
          size="sm"
          icon={copied ? <Check size={14} /> : <Copy size={14} />}
          onClick={() => copy(text)}
        >
          {copied ? t("reveal.copied") : t("reveal.copy")}
        </Button>
      </div>
    </div>
  );

  return (
    <div className="flex flex-col gap-5">
      {/* Primary: LAN-direct */}
      <section className="flex flex-col gap-4">
        <header className="flex flex-col gap-1">
          <h2 className="text-base font-semibold text-text-primary">{t("local.title")}</h2>
          <p className="text-sm text-text-secondary">{t("local.body")}</p>
        </header>
        <McpRuntimeToggle />
        {block(
          t("wizard.get.title"),
          runtime === "docker" ? dockerPullRecipe() : cloneAndBuildRecipe(),
        )}
        <div>
          <Button icon={<Rocket size={16} />} onClick={openWizard}>
            {t("local.cta")}
          </Button>
        </div>
      </section>
    </div>
  );
}

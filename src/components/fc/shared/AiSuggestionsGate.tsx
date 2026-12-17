"use client";

/**
 * The AI PID suggestions button. The analysis route serves the request with
 * the install's own model key; there is no account or quota in front of it.
 *
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";

interface AiSuggestionsGateProps {
  onRequestAi: () => void;
  connected: boolean;
}

export function AiSuggestionsGate({ onRequestAi, connected }: AiSuggestionsGateProps) {
  const tk = useTranslations("fcPanels.aiSuggestionsGate");
  return (
    <Button
      variant="primary"
      size="sm"
      icon={<Sparkles size={12} />}
      onClick={onRequestAi}
      disabled={!connected}
    >
      {tk("getAISuggestions")}
    </Button>
  );
}

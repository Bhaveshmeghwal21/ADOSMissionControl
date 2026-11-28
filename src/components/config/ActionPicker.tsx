"use client";

/** The action select of the controller binding sheet: built-in actions by group, then plugin skills. */

import { useTranslations } from "next-intl";
import { useMemo } from "react";

import { Select, type SelectOptionGroup } from "@/components/ui/select";
import { DS4_ACTIONS } from "@/lib/input/ds4-bindings";
import { useSkillRegistry } from "@/lib/skills";

const GROUP_LABEL: Record<string, string> = {
  flight: "Flight",
  skills: "Skills",
  camera: "Camera",
  view: "View & layers",
  profile: "Profile",
  none: "None",
};

export function ActionPicker({ value, onChange, disabled }: { value: string; onChange: (v: string) => void; disabled?: boolean }) {
  const tq = useTranslations("configUi.controlsSettings");
  const registry = useSkillRegistry((s) => s.skills);
  const options = useMemo<SelectOptionGroup[]>(() => {
    const skills = [...registry.values()].filter((s) => s.source === "plugin");
    return Object.keys(GROUP_LABEL)
      .map((g) => ({
        label: GROUP_LABEL[g],
        options:
          g === "none"
            ? [{ value: "none", label: tq("none") }]
            : g === "skills"
              ? skills.map((s) => ({ value: `skill:${s.id}`, label: s.id }))
              : DS4_ACTIONS.filter((a) => a.group === g).map((a) => ({ value: a.id, label: a.label })),
      }))
      .filter((group) => group.options.length > 0);
  }, [registry, tq]);
  return (
    <Select
      value={value}
      disabled={disabled}
      onChange={onChange}
      options={options}
      className="min-h-12 text-xs"
      ariaLabel={tq("action")}
    />
  );
}

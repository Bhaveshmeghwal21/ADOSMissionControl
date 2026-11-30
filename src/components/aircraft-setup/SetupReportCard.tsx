"use client";

/**
 * @module aircraft-setup/SetupReportCard
 * @description The setup report (date, firmware, vehicle, per-step results)
 * and the parameter-snapshot revert offers: the latest snapshot under a done
 * wizard, and every snapshot in the report.
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronRight, FileClock } from "lucide-react";

import { HoldButton } from "@/components/cockpit/v2/HoldButton";
import { firmwareLabel, resultRows, snapshotTime } from "@/lib/fc-setup/overview";
import { formatValue, setupLabel, setupText } from "@/lib/fc-setup/strings";
import { HOLD_CONFIRM_MS, type SetupReport, type SetupSnapshot, type Wizard } from "@/lib/fc-setup/types";
import type { FcSetupController } from "@/lib/fc-setup/use-fc-setup";
import { cn } from "@/lib/utils";

import { BUTTON } from "./StepCard";

/** A snapshot as the operator reads it: its date and time, else its name. */
function snapshotDate(s: SetupSnapshot): string {
  return snapshotTime(s.ts) ?? snapshotTime(s.file) ?? s.file;
}

function RevertButton({ snapshot, setup, onRestored }: { snapshot: SetupSnapshot; setup: FcSetupController; onRestored: (n: number | null) => void }) {
  return (
    <HoldButton
      holdMs={HOLD_CONFIRM_MS}
      disabled={setup.busy !== null}
      title={setupText("setup.confirm.hold")}
      onFire={() => void setup.revert(snapshot.file).then(onRestored)}
      className={cn(BUTTON, "border border-border-default text-text-primary")}
    >
      {setupText("setup.action.revert")}
    </HoldButton>
  );
}

export function RevertOffer({ snapshot, setup }: { snapshot: SetupSnapshot; setup: FcSetupController }) {
  const t = useTranslations("aircraftSetup");
  const [restored, setRestored] = useState<number | null>(null);
  return (
    <section className="flex flex-col gap-2 rounded-lg border border-border-default bg-bg-secondary p-4">
      <h3 className="flex items-center gap-2 text-base font-semibold text-text-primary">
        <FileClock className="h-4 w-4 text-accent-primary" aria-hidden />
        {setupText("setup.wizard.revert.title")}
      </h3>
      <p className="text-sm text-text-secondary">{setupText("setup.wizard.revert.body", { date: snapshotDate(snapshot) })}</p>
      {restored !== null && <p className="text-sm text-status-success">{t("reverted", { count: restored })}</p>}
      <div>
        <RevertButton snapshot={snapshot} setup={setup} onRestored={setRestored} />
      </div>
    </section>
  );
}

export function ReportCard({ report, wizards, setup }: { report: SetupReport; wizards: Wizard[]; setup: FcSetupController }) {
  const t = useTranslations("aircraftSetup");
  const [restored, setRestored] = useState<number | null>(null);
  const titles: Record<string, string> = {};
  for (const w of wizards) for (const s of w.steps) titles[s.step] = setupText(s.title_key, s.args);
  const steps = Object.entries(report.steps)
    .map(([id, values]): [string, Array<[string, unknown]>] => [id, resultRows(values)])
    .filter(([, rows]) => rows.length > 0);
  const meta: Array<[string, string | null]> = [
    [t("report.date"), report.date ? new Date(report.date).toLocaleString() : null],
    [t("report.firmware"), [firmwareLabel(report.firmware), report.firmware_version].filter(Boolean).join(" ") || null],
    [t("report.vehicle"), report.vehicle_class ? t(`vehicleClass.${report.vehicle_class}`) : null],
  ];
  return (
    <details className="group rounded-lg border border-border-default bg-bg-secondary" data-testid="setup-report">
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-4 text-base font-semibold text-text-primary">
        <ChevronRight className="h-4 w-4 transition-transform group-open:rotate-90" aria-hidden />
        {setupText("setup.wizard.report.title")}
      </summary>
      <div className="flex flex-col gap-4 px-4 pb-4">
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-0.5 text-sm">
          {meta.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-text-secondary">{k}</dt>
              <dd className="text-text-primary">{v ?? "—"}</dd>
            </div>
          ))}
        </dl>
        {steps.length > 0 ? (
          <div className="flex flex-col gap-2">
            {steps.map(([stepId, rows]) => (
              <div key={stepId} className="rounded-md border border-border-default bg-bg-tertiary/40 px-3 py-2">
                <h4 className="mb-1 text-sm font-semibold text-text-primary">{titles[stepId] ?? stepId}</h4>
                <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-0.5 text-xs">
                  {rows.map(([k, v]) => (
                    <div key={k} className="contents">
                      <dt className="truncate text-text-secondary">{setupLabel("result", k)}</dt>
                      <dd className="text-right font-mono tabular-nums text-text-primary">{formatValue(v)}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-text-secondary">{t("report.noSteps")}</p>
        )}
        <div className="flex flex-col gap-2">
          <h4 className="text-sm font-semibold text-text-primary">{t("report.snapshots")}</h4>
          {restored !== null && <p className="text-sm text-status-success">{t("reverted", { count: restored })}</p>}
          {report.snapshots.length > 0 ? (
            report.snapshots.map((s) => (
              <div key={s.file} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="text-text-secondary" title={s.file}>
                  {snapshotDate(s)}
                </span>
                <RevertButton snapshot={s} setup={setup} onRestored={setRestored} />
              </div>
            ))
          ) : (
            <p className="text-sm text-text-secondary">{t("report.noSnapshots")}</p>
          )}
        </div>
      </div>
    </details>
  );
}

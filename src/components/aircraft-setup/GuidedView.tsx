"use client";

/**
 * @module aircraft-setup/GuidedView
 * @description The guided one-step-at-a-time flow behind a wizard's overview:
 * a stepper beside the step when the wizard is wide enough, else a "Step k of
 * n" bar, the step card, and a 1 s confirmation of a finished step before the
 * view moves on.
 * @license GPL-3.0-only
 */

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowLeft, CircleStop } from "lucide-react";

import { guidedSteps } from "@/lib/fc-setup/overview";
import { currentStep } from "@/lib/fc-setup/parse";
import { setupText } from "@/lib/fc-setup/strings";
import type { SetupStep, Wizard } from "@/lib/fc-setup/types";
import type { FcSetupController } from "@/lib/fc-setup/use-fc-setup";
import { cn } from "@/lib/utils";

import { BUTTON, ProgressRing, StepCard, StepDoneBanner, StepStateIcon } from "./StepCard";

/** How long a finished step stays on screen before the guided view moves on. */
const STEP_DONE_MS = 1000;

/** The step to show: `wanted`, except that a step which just finished stays
 *  for {@link STEP_DONE_MS} (with `justDone`) before the view moves on. */
function useAdvance(wizard: Wizard, wanted: SetupStep | null): { step: SetupStep | null; justDone: boolean } {
  const wantedId = wanted?.step ?? null;
  const [shownId, setShownId] = useState<string | null>(wantedId);
  const shown = shownId ? (wizard.steps.find((s) => s.step === shownId) ?? null) : null;
  const holding = shownId !== wantedId && shown?.state === "done";
  if (!holding && shownId !== wantedId) setShownId(wantedId);
  useEffect(() => {
    if (!holding) return;
    const timer = setTimeout(() => setShownId(wantedId), STEP_DONE_MS);
    return () => clearTimeout(timer);
  }, [holding, wantedId]);
  return holding ? { step: shown, justDone: true } : { step: wanted, justDone: false };
}

/** One step at a time: a stepper beside it when the wizard is wide enough,
 *  else a "Step k of n" bar above it; the step card, and the 1 s done
 *  confirmation before moving on. */
export function GuidedView({
  wizard,
  setup,
  stepId,
  stepper,
  isRunning,
  locked,
  onBack,
  onPick,
  onAbort,
}: {
  wizard: Wizard;
  setup: FcSetupController;
  /** One step opened on its own; null follows the engine's current step. */
  stepId: string | null;
  stepper: boolean;
  /** A run of this wizard is in progress. */
  isRunning: boolean;
  locked: boolean;
  onBack: () => void;
  onPick: (step: SetupStep) => void;
  /** Ask to abort the run; null while the confirm is already showing. */
  onAbort: (() => void) | null;
}) {
  const t = useTranslations("aircraftSetup");
  const busy = setup.busy !== null;
  const steps = guidedSteps(wizard);
  const wanted = stepId === null ? currentStep(wizard) : (wizard.steps.find((s) => s.step === stepId) ?? null);
  const { step, justDone } = useAdvance(wizard, wanted);

  // Back to the overview 1 s after the shown step finishes for good: a step
  // run on its own, or the last step of a run. Only once it was seen active,
  // so opening a finished step to read it does not bounce.
  const finished = step !== null && (step.state === "done" || step.state === "skipped");
  const final = finished && !justDone && (stepId !== null || !isRunning);
  const sawActive = useRef(false);
  useEffect(() => {
    if (step && !finished) sawActive.current = true;
  }, [step, finished]);
  useEffect(() => {
    if (!final || !sawActive.current) return;
    const timer = setTimeout(onBack, STEP_DONE_MS);
    return () => clearTimeout(timer);
  }, [final, onBack]);

  const index = step ? steps.findIndex((s) => s.step === step.step) : -1;
  // Bring the step to the top of the page, under the drone picker and tabs,
  // so its pictures, fields and action fit a laptop screen.
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    rootRef.current?.scrollIntoView?.({ block: "start" });
  }, []);

  return (
    <div ref={rootRef} className="flex scroll-mt-2 flex-col gap-3" data-testid="setup-guided">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={onBack} className={cn(BUTTON, "border border-border-default text-text-primary hover:bg-bg-tertiary")} data-testid="setup-back">
          <ArrowLeft className="h-4 w-4" aria-hidden />
          {setupText("setup.overview.back")}
        </button>
        {/* The "Step k of n" bar when there is no stepper beside the step. */}
        {index >= 0 && !stepper ? (
          <div className="flex min-w-40 flex-1 flex-col gap-1" data-testid="setup-step-bar">
            <span className="text-sm font-semibold tabular-nums text-text-primary" data-testid="setup-step-of">
              {setupText("setup.overview.step_of", { k: index + 1, n: steps.length })}
            </span>
            <div className="h-1.5 overflow-hidden rounded-full bg-bg-tertiary">
              <div className="h-full rounded-full bg-accent-primary" style={{ width: `${((index + 1) / steps.length) * 100}%` }} />
            </div>
          </div>
        ) : (
          <span className="flex-1" />
        )}
        {isRunning && onAbort && (
          <button type="button" disabled={busy} onClick={onAbort} className={cn(BUTTON, "bg-status-error text-white")} data-testid="setup-abort">
            <CircleStop className="h-4 w-4" aria-hidden />
            {setupText("setup.action.abort")}
          </button>
        )}
      </div>

      <div className={stepper ? "grid grid-cols-[minmax(12rem,15rem)_minmax(0,1fr)] items-start gap-4" : "flex flex-col gap-4"}>
        {stepper && (
          <ol aria-label={t("steps")} className="flex flex-col gap-1" data-testid="setup-stepper">
            {steps.map((s) => {
              const active = s.step === step?.step;
              return (
                <li key={s.step}>
                  <button
                    type="button"
                    disabled={busy || (locked && !isRunning)}
                    aria-current={active ? "step" : undefined}
                    onClick={() => onPick(s)}
                    className={cn(
                      "flex min-h-12 w-full min-w-0 items-center gap-2 rounded-md px-3 text-left text-sm disabled:opacity-60",
                      active ? "bg-accent-primary/15 font-semibold text-text-primary" : "text-text-secondary hover:bg-bg-tertiary",
                    )}
                    data-testid={`setup-step-${s.step}`}
                  >
                    <StepStateIcon step={s} />
                    <span className="min-w-0 flex-1 truncate">{setupText(s.title_key, s.args)}</span>
                    {s.state === "running" && s.progress !== null && <ProgressRing value={s.progress} size={28} />}
                  </button>
                </li>
              );
            })}
          </ol>
        )}
        <div className="flex min-w-0 flex-col gap-4">
          {step && (justDone || final) && step.state === "done" && <StepDoneBanner step={step} />}
          {step && (
            <StepCard
              key={`${step.wizard}/${step.step}`}
              step={step}
              busy={busy}
              error={setup.requestError}
              onAction={(s, id, args) => void setup.action(s, id, args)}
            />
          )}
        </div>
      </div>
    </div>
  );
}

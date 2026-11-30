"use client";

/**
 * @module cockpit/flight/ApplyProfileFix
 * @description The alert centre's "Apply recommended values" fix: run the
 * ground wizard's ADOS profile step, review what it would change, and write
 * on a hold.
 *
 * @license GPL-3.0-only
 */

import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronRight, Loader2 } from "lucide-react";

import { abortWizard, fetchSetupStatus, rerunStep, runStepAction, setupErrorKey, type SetupTransport } from "@/lib/fc-setup/client";
import { formatValue, hasSetupText, setupText } from "@/lib/fc-setup/strings";
import { HOLD_CONFIRM_MS, type ParamRow, type SetupStep } from "@/lib/fc-setup/types";
import { findStep, useFcSetup } from "@/lib/fc-setup/use-fc-setup";
import { HoldButton } from "../v2/HoldButton";
import { alertText } from "./alert-text";
import { BTN_PRIMARY, BTN_SECONDARY, DIM, FixLinkButton, type FixLink } from "./FixLinkButton";

/** The setup wizard step "Apply recommended values" runs and writes. */
export const APPLY_PROFILE_STEP = { wizard: "ground", step: "ados_profile" } as const;

type ApplyPhase =
  | { phase: "idle" }
  | { phase: "reading" }
  | { phase: "review"; step: SetupStep }
  | { phase: "writing" }
  | { phase: "done" }
  | { phase: "error"; text: string };

/** An engine code in words: `setup.err.<code>`, else `setup.blocker.<code>`,
 *  else the key itself when the spec has it; never the raw key. */
function codeText(code: string): string {
  for (const key of [`setup.err.${code}`, `setup.blocker.${code}`, code]) {
    if (hasSetupText(key)) return setupText(key);
  }
  return alertText("apply.failed");
}

/** A refused request in words. */
function errorText(err: unknown): string {
  const key = setupErrorKey(err);
  return key ? codeText(key) : alertText("apply.failed");
}

/** The step's own failure text, else the generic one. */
function stepFailure(step: SetupStep): string {
  return step.blockers.length > 0 ? codeText(step.blockers[0]) : alertText("apply.failed");
}

/** Whether the FC already holds the value a profile row writes. A float read
 *  back from the FC may carry single-precision noise. */
function rowAlreadySet(p: ParamRow): boolean {
  if (p.have === null || p.have === undefined) return false;
  const want = Number(p.value);
  if (!Number.isFinite(want)) return false;
  return Math.abs(p.have - want) <= 1e-6 * Math.max(1, Math.abs(want));
}

/** The profile rows a write changes, and those the FC already holds. */
export function splitProfileRows(rows: readonly ParamRow[]): { changes: ParamRow[]; same: ParamRow[] } {
  const changes: ParamRow[] = [];
  const same: ParamRow[] = [];
  for (const p of rows) (rowAlreadySet(p) ? same : changes).push(p);
  return { changes, same };
}

function ReviewRow({ p, testId }: { p: ParamRow; testId: string }) {
  const unknown = p.have === null || p.have === undefined;
  return (
    <tr data-testid={testId} className="border-t border-white/10">
      <td className="py-[3px] pr-2 font-mono">{p.name}</td>
      <td className={`py-[3px] pr-1 text-right ${unknown ? DIM : ""}`}>{unknown ? alertText("param.notReported") : formatValue(p.have)}</td>
      <td aria-hidden className={`px-1 ${DIM}`}>
        →
      </td>
      <td className="py-[3px] font-semibold">{formatValue(p.value)}</td>
    </tr>
  );
}

/** What a write of the ADOS profile changes: each changed row as current →
 *  new, the rows already set folded behind "N already set", and the restart
 *  line when applying reboots the FC (`args.reboots`). */
export function ProfileReview({ step }: { step: SetupStep }) {
  const [showSame, setShowSame] = useState(false);
  const { changes, same } = splitProfileRows(step.params);
  return (
    <div className="flex flex-col gap-1.5" data-testid="alert-apply-writes">
      <div className="text-[11px] font-semibold uppercase tracking-wide opacity-80">
        {changes.length > 0 ? alertText("apply.changes", { count: changes.length }) : alertText("apply.nothingToChange")}
      </div>
      {changes.length > 0 ? (
        <table className="w-full border-collapse text-[11px] tabular-nums">
          <thead className="sr-only">
            <tr>
              <th>{alertText("param.name")}</th>
              <th>{alertText("param.current")}</th>
              <th aria-hidden />
              <th>{alertText("param.new")}</th>
            </tr>
          </thead>
          <tbody>
            {changes.map((p) => (
              <ReviewRow key={p.name} p={p} testId="alert-apply-change" />
            ))}
          </tbody>
        </table>
      ) : null}
      {same.length > 0 ? (
        <div>
          <button
            type="button"
            aria-expanded={showSame}
            onClick={() => setShowSame(!showSame)}
            className={`fs-hit flex min-h-[48px] items-center gap-1.5 px-1 text-[11px] ${DIM}`}
            data-testid="alert-apply-same-toggle"
          >
            {showSame ? <ChevronDown className="h-3 w-3" aria-hidden /> : <ChevronRight className="h-3 w-3" aria-hidden />}
            {alertText("apply.alreadySet", { count: same.length })}
          </button>
          {showSame ? (
            <table className={`w-full border-collapse text-[11px] tabular-nums ${DIM}`}>
              <tbody>
                {same.map((p) => (
                  <ReviewRow key={p.name} p={p} testId="alert-apply-same" />
                ))}
              </tbody>
            </table>
          ) : null}
        </div>
      ) : null}
      {step.args.reboots === true ? (
        <p role="note" className="text-[11px] font-semibold" style={{ color: "var(--fs-warn)" }} data-testid="alert-apply-reboots">
          {alertText("apply.reboots")}
        </p>
      ) : null}
    </div>
  );
}

/** The ADOS profile step this fix runs, when the engine already holds it
 *  waiting for the operator (an earlier review left open, here or on another
 *  client); null otherwise. */
async function openReview(transport: SetupTransport): Promise<SetupStep | null> {
  const { wizard, step: stepId } = APPLY_PROFILE_STEP;
  const status = await fetchSetupStatus(transport);
  if (status.running?.wizard !== wizard || status.running.step !== stepId) return null;
  const step = findStep(status, wizard, stepId);
  return step && step.state === "waiting_user" ? step : null;
}

/** "Apply recommended values": run the ground wizard's ADOS profile step (it
 *  writes nothing yet and lists what it would write), show what changes, and
 *  write on a hold. The engine refuses while armed and snapshots every
 *  parameter before the first write. While the review shows, the engine holds
 *  that step open: Cancel, or the row going away, aborts it so Aircraft setup
 *  is not left blocked by a step nothing shows. `onReview` reports while the
 *  review (or its write) is up, so the row hides its own table. */
export function ApplyProfileFix({
  transport,
  setup,
  onReview,
}: {
  transport: SetupTransport;
  setup: (step?: string) => FixLink;
  onReview?: (open: boolean) => void;
}) {
  const [s, setS] = useState<ApplyPhase>({ phase: "idle" });
  const { wizard, step: stepId } = APPLY_PROFILE_STEP;
  const phase = useRef(s.phase);
  const transportRef = useRef(transport);
  useEffect(() => {
    phase.current = s.phase;
    transportRef.current = transport;
    onReview?.(s.phase === "review" || s.phase === "writing");
  }, [s.phase, transport, onReview]);
  // Unmounting with the review up aborts the step it holds open.
  useEffect(
    () => () => {
      if (phase.current === "review") abortWizard(transportRef.current, wizard).catch(() => undefined);
    },
    [wizard],
  );
  const reviewOrFail = (step: SetupStep) =>
    setS(step.state === "failed" ? { phase: "error", text: stepFailure(step) } : { phase: "review", step });
  const read = () => {
    setS({ phase: "reading" });
    rerunStep(transport, wizard, stepId).then(reviewOrFail, (err: unknown) => {
      // The step is already waiting from an earlier review: pick it up.
      if (setupErrorKey(err) !== "wizard_running") {
        setS({ phase: "error", text: errorText(err) });
        return;
      }
      openReview(transport).then(
        (step) => (step ? reviewOrFail(step) : setS({ phase: "error", text: errorText(err) })),
        () => setS({ phase: "error", text: errorText(err) }),
      );
    });
  };
  const cancel = () => {
    setS({ phase: "idle" });
    abortWizard(transport, wizard).catch(() => undefined);
  };
  const write = (actionId: string) => {
    setS({ phase: "writing" });
    runStepAction(transport, wizard, stepId, actionId).then(
      (next) =>
        setS(next.state === "done" ? { phase: "done" } : next.state === "failed" ? { phase: "error", text: stepFailure(next) } : { phase: "writing" }),
      (err: unknown) => setS({ phase: "error", text: errorText(err) }),
    );
  };
  switch (s.phase) {
    case "idle":
      return (
        <button type="button" onClick={read} className={BTN_PRIMARY} data-testid="alert-fix-apply">
          {alertText("action.apply")}
        </button>
      );
    case "reading":
      return (
        <span className={`flex items-center gap-1.5 text-xs ${DIM}`} role="status">
          <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
          {alertText("apply.reading")}
        </span>
      );
    case "review": {
      const action = s.step.actions.find((a) => a.style === "primary") ?? s.step.actions[0];
      return (
        <div className="flex w-full flex-col gap-1.5" data-testid="alert-apply-review">
          <ProfileReview step={s.step} />
          <p className={`text-[11px] ${DIM}`}>{alertText("apply.snapshot")}</p>
          <div className="flex flex-wrap items-center gap-2">
            {action ? (
              <HoldButton
                holdMs={HOLD_CONFIRM_MS}
                onFire={() => write(action.id)}
                title={setupText("setup.confirm.hold")}
                className={BTN_PRIMARY}
                data-testid="alert-apply-hold"
              >
                {alertText("action.apply")}
              </HoldButton>
            ) : null}
            <button type="button" onClick={cancel} className={BTN_SECONDARY} data-testid="alert-apply-cancel">
              {alertText("action.cancel")}
            </button>
          </div>
        </div>
      );
    }
    case "writing":
      return <FollowApply transport={transport} onEnd={setS} />;
    case "done":
      return (
        <span role="status" data-testid="alert-apply-done" className="text-xs font-semibold">
          {alertText("apply.done")}
        </span>
      );
    case "error":
      return (
        <div className="flex flex-wrap items-center gap-2" data-testid="alert-apply-error">
          <span role="alert" className="text-xs" style={{ color: "var(--fs-text-crit)" }}>
            {s.text}
          </span>
          <FixLinkButton to={setup(stepId)}>{alertText("action.openSetup")}</FixLinkButton>
        </div>
      );
  }
}

/** Follow the written step on the setup stream until it ends. */
function FollowApply({ transport, onEnd }: { transport: SetupTransport; onEnd: (s: ApplyPhase) => void }) {
  const { status } = useFcSetup(transport);
  const step = findStep(status, APPLY_PROFILE_STEP.wizard, APPLY_PROFILE_STEP.step);
  const state = step?.state;
  useEffect(() => {
    if (!step) return;
    if (state === "done") onEnd({ phase: "done" });
    else if (state === "failed") onEnd({ phase: "error", text: stepFailure(step) });
  }, [state, step, onEnd]);
  return (
    <span className={`flex items-center gap-1.5 text-xs ${DIM}`} role="status" data-testid="alert-apply-writing">
      <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
      {alertText("apply.writing")}
    </span>
  );
}

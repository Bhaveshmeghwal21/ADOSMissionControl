"use client";

/**
 * @module config/RcTransmitterCard
 * @description An EdgeTX/OpenTX radio's setup: channel order, reverses, the
 * switch channels, a live channel monitor and why arming is refused. The
 * `browser` target edits the radio plugged into this computer; `station`
 * edits the one plugged into the ground station, over its REST API.
 *
 * @license GPL-3.0-only
 */

import { useCallback, useEffect, useState } from "react";

import { Select } from "@/components/ui/select";
import { AgentHttpError } from "@/lib/agent/agent-client/transport";
import { groundStationApiFromAgent } from "@/lib/api/ground-station-api";
import { specString } from "@/lib/cockpit/spec-strings";
import { usePadStatusStore } from "@/lib/input/pad-status";
import { RC_DEFAULTS, RC_SPEC } from "@/lib/input/rc-pad";
import { RC_CHANNEL_ORDERS, validateRcSettings, type RcFunction, type RcSettings } from "@/lib/input/rc-transmitter";
import { useAgentConnectionStore } from "@/stores/agent-connection";
import { useInputStore } from "@/stores/input-store";

const FUNCTIONS: readonly RcFunction[] = ["A", "E", "T", "R"];
const SWITCHES = ["arm_channel", "kill_channel", "rth_channel", "pause_channel"] as const;
type SwitchField = (typeof SWITCHES)[number];

const OFF = "off";
const SWITCH_OPTIONS = [
  { value: OFF, label: specString("controls.rc.channel_off") },
  ...Array.from({ length: RC_SPEC.switch_channel_max - RC_SPEC.switch_channel_min + 1 }, (_, i) => {
    const n = RC_SPEC.switch_channel_min + i;
    return { value: String(n), label: specString("controls.rc.channel", { n }) };
  }),
];
const ORDER_OPTIONS = RC_CHANNEL_ORDERS.map((o) => ({ value: o, label: o }));

/** The station's refusal message from a 422 body, else the error's text. */
function errorMessage(err: unknown): string {
  if (err instanceof AgentHttpError) {
    try {
      const body = JSON.parse(err.body) as { detail?: { error?: { message?: string; code?: string } } };
      const e = body.detail?.error;
      if (e?.message ?? e?.code) return (e.message ?? e.code) as string;
    } catch {
      // Not JSON: fall through to the raw text.
    }
  }
  return err instanceof Error ? err.message : String(err);
}

interface EditorProps {
  rc: RcSettings;
  onChange: (next: RcSettings) => void;
  channels: readonly number[] | null;
  armBlock: string | null;
  status: string | null;
}

function RcEditor({ rc, onChange, channels, armBlock, status }: EditorProps) {
  const toggleReverse = (f: RcFunction, on: boolean) =>
    onChange({ ...rc, reverse: on ? [...rc.reverse.filter((r) => r !== f), f] : rc.reverse.filter((r) => r !== f) });
  const setSwitch = (field: SwitchField, v: string) => onChange({ ...rc, [field]: v === OFF ? null : Number(v) });
  const on = (n: number | null) => n !== null && (channels?.[n - 1] ?? -1) > RC_SPEC.conditioning.switch_on_above;

  return (
    <section className="flex flex-col gap-3 rounded border border-border-default p-4 text-xs" data-testid="rc-transmitter-card">
      <h3 className="text-sm font-semibold">{specString("controls.rc.title")}</h3>
      <p className="text-text-secondary">{specString("controls.rc.hint")}</p>
      {armBlock && (
        <p role="status" className="text-status-warning" data-testid="rc-arm-block">
          {specString(`controls.rc.blocked.${armBlock}`)}
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Select
          label={specString("controls.rc.channel_order")}
          options={ORDER_OPTIONS}
          value={rc.channel_order}
          onChange={(v) => onChange({ ...rc, channel_order: v })}
        />
        {SWITCHES.map((field) => (
          <Select
            key={field}
            label={specString(`controls.rc.${field}`)}
            options={SWITCH_OPTIONS}
            value={rc[field] === null ? OFF : String(rc[field])}
            onChange={(v) => setSwitch(field, v)}
          />
        ))}
      </div>
      <fieldset className="flex flex-wrap gap-4">
        <legend className="mb-1 text-text-secondary">{specString("controls.rc.reverse")}</legend>
        {FUNCTIONS.map((f) => (
          <label key={f} className="flex min-h-12 items-center gap-2">
            <input type="checkbox" checked={rc.reverse.includes(f)} onChange={(e) => toggleReverse(f, e.target.checked)} />
            {specString(`controls.rc.fn.${f}`)}
          </label>
        ))}
      </fieldset>
      {channels && (
        <div className="flex flex-col gap-1" data-testid="rc-monitor">
          <span className="text-text-secondary">{specString("controls.rc.monitor")}</span>
          {channels.slice(0, 8).map((v, i) => (
            <div key={i} className="flex items-center gap-2">
              <span className="w-10 font-mono">{specString("controls.rc.channel", { n: i + 1 })}</span>
              <div className="relative h-2 flex-1 rounded bg-white/5">
                <div
                  className="absolute top-0 h-2 rounded bg-accent-primary"
                  style={{ left: `${Math.min(50, 50 + v * 50)}%`, width: `${Math.abs(v) * 50}%` }}
                />
              </div>
            </div>
          ))}
          <div className="flex flex-wrap gap-3">
            {SWITCHES.filter((f) => rc[f] !== null).map((f) => (
              <span key={f} data-on={on(rc[f])} className={on(rc[f]) ? "text-accent-primary" : "text-text-tertiary"}>
                {specString(`controls.rc.${f}`)}
              </span>
            ))}
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => onChange({ ...RC_DEFAULTS, reverse: [...RC_DEFAULTS.reverse] })}
          data-testid="rc-reset"
          className="min-h-12 rounded border px-3 text-xs"
        >
          {specString("controls.rc.reset")}
        </button>
        {status && <span className="text-text-secondary" data-testid="rc-status">{status}</span>}
      </div>
    </section>
  );
}

function BrowserRcCard() {
  const rc = useInputStore((s) => s.rc);
  const setRc = useInputStore((s) => s.setRc);
  const channels = useInputStore((s) => s.rcChannels);
  const armBlock = usePadStatusStore((s) => s.rcArmBlock);
  const [status, setStatus] = useState<string | null>(null);
  const onChange = (next: RcSettings) => {
    const err = setRc(next);
    setStatus(err ? specString("controls.rc.invalid", { error: err }) : specString("controls.rc.saved"));
  };
  return <RcEditor rc={rc} onChange={onChange} channels={channels} armBlock={armBlock} status={status} />;
}

function StationRcCard() {
  const agentUrl = useAgentConnectionStore((s) => s.agentUrl);
  const apiKey = useAgentConnectionStore((s) => s.apiKey);
  const [rc, setRcState] = useState<RcSettings | null>(null);
  const [armBlock, setArmBlock] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    const api = groundStationApiFromAgent(agentUrl, apiKey);
    if (!api) return;
    let cancelled = false;
    api
      .getGroundInput()
      .then((s) => {
        if (cancelled) return;
        const v = validateRcSettings(s.rc, RC_SPEC);
        setRcState(v.ok ? v.settings : { ...RC_DEFAULTS, reverse: [...RC_DEFAULTS.reverse] });
        setArmBlock(s.rc_arm_block ?? null);
      })
      .catch((err: unknown) => {
        if (!cancelled) setStatus(errorMessage(err));
      });
    return () => {
      cancelled = true;
    };
  }, [agentUrl, apiKey]);

  const onChange = useCallback(
    (next: RcSettings) => {
      const v = validateRcSettings(next, RC_SPEC);
      if (!v.ok) {
        setStatus(specString("controls.rc.invalid", { error: v.error }));
        return;
      }
      const api = groundStationApiFromAgent(agentUrl, apiKey);
      if (!api) return;
      const prev = rc;
      setRcState(v.settings);
      api
        .setGroundRc(v.settings)
        .then((r) => {
          setRcState(r.rc);
          setArmBlock(null);
          setStatus(specString("controls.rc.saved"));
        })
        .catch((err: unknown) => {
          setRcState(prev);
          setStatus(specString("controls.rc.invalid", { error: errorMessage(err) }));
        });
    },
    [agentUrl, apiKey, rc],
  );

  if (!rc) return status ? <p className="text-xs text-status-error">{status}</p> : null;
  return <RcEditor rc={rc} onChange={onChange} channels={null} armBlock={armBlock} status={status} />;
}

/** The RC transmitter setup for the radio on this computer or on the ground station. */
export function RcTransmitterCard({ target }: { target: "browser" | "station" }) {
  return target === "browser" ? <BrowserRcCard /> : <StationRcCard />;
}

"use client";

/**
 * @module ground-station/RadioAdaptersView
 * @description Multi-adapter WFB view: a receive-diversity summary (receive
 * adapters, combined loss vs the best single adapter and the gain ratio) and
 * one card per adapter (interface, role, TX badge, antenna, driver, RSSI per
 * chain, packets, loss, FEC recoveries, verification). With a role writer the
 * card carries a role selector; the radio services apply a new role when they
 * next start, which the card says.
 * @license GPL-3.0-only
 */

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Antenna, Layers } from "lucide-react";
import {
  adapterLossPct,
  type DiversitySummary,
  type RadioAdapter,
  type RadioAdapterRole,
} from "@/lib/api/ground-station-api";
import type { RingBuffer } from "@/lib/ring-buffer";
import { useAdapterRssiHistoryStore } from "@/stores/ground-station/adapter-rssi-history-store";
import { Chip, LaneCard, StatRow, fmtNum, type ChipTone } from "./lane-ui";
import { RssiSparkline } from "./RssiSparkline";

const ROLE_TONE: Record<string, ChipTone> = {
  rxtx: "accent",
  rx: "success",
  tx: "warning",
  mesh: "muted",
};

const ROLES: RadioAdapterRole[] = ["rxtx", "rx", "tx", "mesh", "survey", "idle"];

/** Store `role` for `adapter`; rejects when the write fails. */
export type SetAdapterRole = (adapter: RadioAdapter, role: RadioAdapterRole) => Promise<void>;

const pct = (v: number | null) => (v === null ? fmtNum(null) : `${v.toFixed(2)} %`);

interface AdapterCardProps {
  adapter: RadioAdapter;
  rings: RingBuffer<number>[] | undefined;
  rev: number;
  onSetRole?: SetAdapterRole;
}

function RoleSelect({ adapter, onSetRole }: { adapter: RadioAdapter; onSetRole: SetAdapterRole }) {
  const t = useTranslations("hardware.radio.adapters");
  const [state, setState] = useState<{ role: RadioAdapterRole; status: "saving" | "saved" | "failed" } | null>(null);
  const value = state?.role ?? adapter.role ?? "";
  const choose = (role: RadioAdapterRole) => {
    setState({ role, status: "saving" });
    onSetRole(adapter, role).then(
      () => setState({ role, status: "saved" }),
      () => setState({ role, status: "failed" }),
    );
  };
  return (
    <div className="mb-2 flex flex-col gap-1">
      <label className="flex items-center justify-between gap-2 text-xs text-text-secondary">
        {t("roleSelect")}
        <select
          className="rounded border border-border-default bg-bg-primary px-1.5 py-0.5 text-xs text-text-primary"
          value={value}
          disabled={state?.status === "saving"}
          onChange={(e) => choose(e.target.value as RadioAdapterRole)}
        >
          {adapter.role === null ? <option value="">{t("role.unknown")}</option> : null}
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {t(`role.${r}`)}
            </option>
          ))}
        </select>
      </label>
      {state?.status === "saved" ? (
        <p className="text-xs text-status-warning">{t("roleRestart")}</p>
      ) : state?.status === "failed" ? (
        <p className="text-xs text-status-error">{t("roleFailed")}</p>
      ) : null}
    </div>
  );
}

function AdapterCard({ adapter, rings, rev, onSetRole }: AdapterCardProps) {
  const t = useTranslations("hardware.radio.adapters");
  const loss = adapterLossPct(adapter);
  const canSetRole = onSetRole !== undefined && (adapter.usb_path !== null || adapter.mac !== null);
  return (
    <div className="rounded border border-border-default bg-bg-primary/40 p-3" aria-label={adapter.iface} role="group">
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        <span className="font-mono text-sm font-semibold text-text-primary">{adapter.iface}</span>
        <Chip tone={adapter.role ? (ROLE_TONE[adapter.role] ?? "muted") : "muted"}>
          {adapter.role ? t(`role.${adapter.role}`) : t("role.unknown")}
        </Chip>
        {adapter.tx_active ? <Chip tone="warning">{t("txBadge")}</Chip> : null}
        {adapter.verified === true ? (
          <Chip tone="success">{t("verified")}</Chip>
        ) : adapter.verified === false ? (
          <Chip tone="warning">{t("unverified")}</Chip>
        ) : null}
      </div>
      {canSetRole ? <RoleSelect adapter={adapter} onSetRole={onSetRole} /> : null}
      <dl>
        <StatRow label={t("antenna")} value={adapter.antenna ?? t("notReported")} />
        <StatRow label={t("driver")} value={adapter.driver ?? t("notReported")} />
        {adapter.rssi_dbm.length === 0 ? (
          <StatRow label={t("rssi")} value={fmtNum(null)} />
        ) : (
          adapter.rssi_dbm.map((v, i) => {
            const chainLabel = t("rssiChain", { chain: String.fromCharCode(65 + i) });
            return (
              <StatRow
                key={i}
                label={chainLabel}
                value={
                  <span className="inline-flex items-center gap-2">
                    <RssiSparkline ring={rings?.[i]} rev={rev} label={t("rssiHistory", { iface: adapter.iface, chain: chainLabel })} />
                    {`${fmtNum(v)} dBm`}
                  </span>
                }
              />
            );
          })
        )}
        <StatRow label={t("packets")} value={fmtNum(adapter.packets)} />
        {adapter.fec_rec === null && loss !== null ? (
          // FEC is per stream when several adapters receive it, so the
          // per-adapter loss is the agent's estimate.
          <StatRow label={t("lost")} value={<span title={t("lostEstimate")}>≈ {pct(loss)}</span>} />
        ) : (
          <StatRow label={t("lost")} value={pct(loss)} />
        )}
        <StatRow
          label={t("fecRec")}
          value={
            adapter.fec_rec === null ? (
              <span title={t("fecRecPerStream")}>—</span>
            ) : (
              fmtNum(adapter.fec_rec)
            )
          }
        />
      </dl>
    </div>
  );
}

interface RadioAdaptersViewProps {
  adapters: readonly RadioAdapter[];
  summary: DiversitySummary;
  /** Keys the RSSI history (the node the adapters belong to). */
  historyKey: string;
  /** Writes an adapter's role; without it the role is shown, not editable. */
  onSetRole?: SetAdapterRole;
}

export function RadioAdaptersView({ adapters, summary, historyKey, onSetRole }: RadioAdaptersViewProps) {
  const t = useTranslations("hardware.radio.adapters");
  const record = useAdapterRssiHistoryStore((s) => s.record);
  const history = useAdapterRssiHistoryStore((s) => s.byNode[historyKey]);
  const rev = useAdapterRssiHistoryStore((s) => s.rev);
  // Each new adapters reading appends one sample per chain to its ring.
  useEffect(() => {
    record(historyKey, adapters);
  }, [record, historyKey, adapters]);
  return (
    <div className="flex flex-col gap-3">
      {/* Diversity needs two receive adapters; a TX or mesh second card is not diversity. */}
      {summary.rxAdapters >= 2 ? (
        <LaneCard title={t("diversity.title")} icon={Layers}>
          <dl className="grid gap-x-6 sm:grid-cols-3">
            <StatRow label={t("diversity.rxAdapters")} value={fmtNum(summary.rxAdapters)} />
            <StatRow label={t("diversity.combined")} value={pct(summary.combinedLossPct)} />
            <StatRow label={t("diversity.best")} value={pct(summary.bestSingleLossPct)} />
          </dl>
          <p className="mt-2 text-xs text-text-secondary">
            {summary.gainRatio !== null
              ? t("diversity.gain", { ratio: summary.gainRatio.toFixed(1) })
              : t("diversity.gainNone")}
          </p>
        </LaneCard>
      ) : null}
      <LaneCard title={t("title")} icon={Antenna}>
        <p className="mb-3 text-xs text-text-tertiary">{t("description")}</p>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {adapters.map((a) => (
            <AdapterCard key={a.iface} adapter={a} rings={history?.[a.iface]} rev={rev} onSetRole={onSetRole} />
          ))}
        </div>
      </LaneCard>
    </div>
  );
}

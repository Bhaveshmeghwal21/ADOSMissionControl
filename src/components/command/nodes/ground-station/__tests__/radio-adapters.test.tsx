/**
 * @license GPL-3.0-only
 *
 * Multi-adapter radio view: the diversity summary math (agent verdict wins,
 * otherwise derived from the receive adapters) and one card per adapter.
 */

import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, act, fireEvent, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../../../../locales/en.json";
import {
  adapterLossPct,
  adapterRoleUpdate,
  diversitySummary,
  normalizeRadioAdapters,
} from "@/lib/api/ground-station/radio-adapters";
import { RadioAdaptersView } from "../RadioAdaptersView";
import {
  RSSI_HISTORY_CAPACITY,
  useAdapterRssiHistoryStore,
} from "@/stores/ground-station/adapter-rssi-history-store";

afterEach(cleanup);

const WIRE = [
  { iface: "wlan1", mac: "02:00:00:00:01:01", usb_path: "1-1.2", driver: "rtl88x2eu", role: "rxtx", antenna: "omni-5.8", tx_active: true, rssi_dbm: [-48, -51], packets: 990, lost: 10, fec_rec: 540, verified: true },
  { iface: "wlan2", role: "rx", antenna: "lhcp-patch", rssi_dbm: [-55], packets: 980, lost: 20, fec_rec: 612, verified: true },
  { iface: "wlan3", role: "rx", rssi_dbm: [], packets: 970, lost: 30, fec_rec: 700, verified: false },
  { iface: "wlan4", role: "mesh", packets: 500, lost: 0 },
  { role: "rx" },
];

describe("normalizeRadioAdapters", () => {
  it("keeps wire fields, drops entries without an iface and nulls unknown roles", () => {
    const out = normalizeRadioAdapters([...WIRE, { iface: "wlan9", role: "laser" }]);
    expect(out.map((a) => a.iface)).toEqual(["wlan1", "wlan2", "wlan3", "wlan4", "wlan9"]);
    expect(out[0].rssi_dbm).toEqual([-48, -51]);
    expect(out[1].mac).toBeNull();
    expect(out[4].role).toBeNull();
    expect(normalizeRadioAdapters(undefined)).toEqual([]);
  });
});

describe("diversitySummary", () => {
  const adapters = normalizeRadioAdapters(WIRE);

  it("derives receive adapters and the best single loss from rx/rxtx adapters", () => {
    expect(adapterLossPct(adapters[0])).toBeCloseTo(1.0);
    const s = diversitySummary(adapters, null, 0.25);
    expect(s.rxAdapters).toBe(3);
    expect(s.bestSingleLossPct).toBeCloseTo(1.0);
    expect(s.combinedLossPct).toBe(0.25);
    expect(s.gainRatio).toBeCloseTo(4.0);
  });

  it("prefers the agent's own diversity verdict", () => {
    const s = diversitySummary(adapters, { rx_adapters: 3, combined_loss_pct: 0.1, best_single_loss_pct: 1.2 }, 0.5);
    expect(s.combinedLossPct).toBe(0.1);
    expect(s.bestSingleLossPct).toBe(1.2);
    expect(s.gainRatio).toBeCloseTo(12);
  });

  it("reports no gain when combined loss is zero or unknown", () => {
    expect(diversitySummary(adapters, null, 0).gainRatio).toBeNull();
    expect(diversitySummary(adapters, null, null).gainRatio).toBeNull();
    expect(diversitySummary([], null, 1).bestSingleLossPct).toBeNull();
  });
});

describe("adapter roles", () => {
  const adapters = normalizeRadioAdapters(WIRE.slice(0, 3));

  it("matches by USB path, else by MAC, else not at all", () => {
    expect(adapterRoleUpdate(adapters[0], "mesh")).toEqual({ usb_path: "1-1.2", role: "mesh" });
    expect(adapterRoleUpdate({ ...adapters[0], usb_path: null }, "rx")).toEqual({ mac: "02:00:00:00:01:01", role: "rx" });
    expect(adapterRoleUpdate(adapters[1], "rx")).toBeNull();
  });

  it("offers a selector only for an adapter it can match, and says a restart applies the role", async () => {
    const onSetRole = vi.fn().mockResolvedValue(undefined);
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <RadioAdaptersView adapters={adapters} summary={diversitySummary(adapters)} historyKey="gs-role" onSetRole={onSetRole} />
      </NextIntlClientProvider>,
    );
    expect(screen.getAllByRole("combobox")).toHaveLength(1);
    fireEvent.change(screen.getByRole("combobox", { name: "Role" }), { target: { value: "survey" } });
    expect(onSetRole).toHaveBeenCalledWith(adapters[0], "survey");
    await waitFor(() => expect(screen.getByText("Saved. Restart the radio services to apply it.")).toBeTruthy());
  });

  it("reports a write that failed", async () => {
    const onSetRole = vi.fn().mockRejectedValue(new Error("422"));
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <RadioAdaptersView adapters={adapters} summary={diversitySummary(adapters)} historyKey="gs-role2" onSetRole={onSetRole} />
      </NextIntlClientProvider>,
    );
    fireEvent.change(screen.getByRole("combobox", { name: "Role" }), { target: { value: "idle" } });
    await waitFor(() => expect(screen.getByText("The role was not saved.")).toBeTruthy());
  });
});

describe("RadioAdaptersView", () => {
  it("renders one card per adapter and the diversity summary", () => {
    const adapters = normalizeRadioAdapters(WIRE.slice(0, 3));
    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <RadioAdaptersView adapters={adapters} summary={diversitySummary(adapters, null, 0.25)} historyKey="gs-a" />
      </NextIntlClientProvider>,
    );
    for (const iface of ["wlan1", "wlan2", "wlan3"]) {
      expect(screen.getByRole("group", { name: iface })).toBeTruthy();
    }
    const wlan1 = screen.getByRole("group", { name: "wlan1" });
    expect(wlan1.textContent).toContain("RX+TX");
    expect(wlan1.textContent).toContain("omni-5.8");
    expect(wlan1.textContent).toContain("-51 dBm");
    expect(screen.getByRole("group", { name: "wlan3" }).textContent).toContain("Unverified");
    expect(screen.getByText("Gain ×4.0 over the best single adapter")).toBeTruthy();
  });

  it("keeps a bounded per-chain RSSI history per iface and draws it", () => {
    const view = (adapters: ReturnType<typeof normalizeRadioAdapters>) => (
      <NextIntlClientProvider locale="en" messages={messages}>
        <RadioAdaptersView adapters={adapters} summary={diversitySummary(adapters)} historyKey="gs-b" />
      </NextIntlClientProvider>
    );
    const first = normalizeRadioAdapters(WIRE.slice(0, 2));
    const { rerender } = render(view(first));
    // Re-rendering the same reading never double-counts it.
    rerender(view(first));
    for (let i = 0; i < RSSI_HISTORY_CAPACITY + 10; i += 1) {
      act(() => {
        rerender(view(normalizeRadioAdapters(WIRE.slice(0, 2))));
      });
    }
    const hist = useAdapterRssiHistoryStore.getState().byNode["gs-b"];
    expect(hist.wlan1).toHaveLength(2);
    expect(hist.wlan2).toHaveLength(1);
    expect(hist.wlan1[0].length).toBe(RSSI_HISTORY_CAPACITY);
    const spark = screen.getByRole("img", { name: "wlan1 RSSI A history" });
    expect(spark.querySelector("polyline")).not.toBeNull();
  });
});

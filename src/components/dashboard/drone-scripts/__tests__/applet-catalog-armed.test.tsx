/**
 * Adding an applet with tunables asks the armed-write confirmation first, and
 * a declined confirmation sends nothing to the flight controller.
 *
 * @license GPL-3.0-only
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import en from "../../../../../locales/en.json";

const h = vi.hoisted(() => {
  const uploadFileViaFtp = vi.fn(async () => undefined);
  const params = {
    getParameter: vi.fn(async () => ({ value: 1 })),
    setParameter: vi.fn(async () => ({ success: true })),
    commitParamsToFlash: vi.fn(async () => ({ success: true })),
  };
  return {
    confirm: vi.fn(),
    uploadFileViaFtp,
    mocks: [uploadFileViaFtp, ...Object.values(params)],
    protocol: { ...params, facets: { ftp: { uploadFileViaFtp } } },
  };
});

vi.mock("@/lib/fc/param-write", () => ({ confirmArmedParamWrite: h.confirm }));
vi.mock("@/stores/drone-manager", () => ({
  selectSelectedProtocol: () => h.protocol,
  useDroneManager: (sel: (s: unknown) => unknown) => sel({ selectedDroneId: "drone-1" }),
}));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));

import { AppletCatalog } from "../AppletCatalog";
import { APPLET_CATALOG } from "../applet-catalog";

async function addFirstAppletWithParams() {
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <AppletCatalog />
    </NextIntlClientProvider>,
  );
  const index = APPLET_CATALOG.findIndex((e) => e.params?.length);
  const button = screen.getAllByRole("button", { name: "Add" })[index];
  await act(async () => fireEvent.click(button));
  return APPLET_CATALOG[index];
}

beforeEach(() => {
  h.confirm.mockReset();
  for (const fn of h.mocks) fn.mockClear();
});

describe("AppletCatalog armed writes", () => {
  it("sends nothing when the operator declines the armed confirmation", async () => {
    h.confirm.mockResolvedValue(false);
    const entry = await addFirstAppletWithParams();
    expect(h.confirm).toHaveBeenCalledWith("drone-1", expect.any(String), entry.params!.map((p) => p.name));
    expect(h.uploadFileViaFtp).not.toHaveBeenCalled();
    expect(h.protocol.setParameter).not.toHaveBeenCalled();
  });

  it("writes the tunables once confirmed", async () => {
    h.confirm.mockResolvedValue(true);
    await addFirstAppletWithParams();
    expect(h.protocol.setParameter).toHaveBeenCalled();
  });
});

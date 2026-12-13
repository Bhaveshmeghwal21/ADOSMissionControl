/**
 * @license GPL-3.0-only
 *
 * The desktop USB radio quick-select: shown only when the app carries the
 * radio, says whether its services run, and fills the UDP listen endpoint.
 */

import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../../locales/en.json";
import { UsbRadioPreset } from "../UsbRadioPreset";
import type { ElectronRadioStatus } from "@/types/electron";

afterEach(() => {
  cleanup();
  delete window.electronAPI;
});

function withRadio(status: ElectronRadioStatus) {
  // Only the radio bridge is under test; the rest of the desktop API is absent.
  const api = { radio: { status: () => Promise.resolve(status) } } as unknown as Window["electronAPI"];
  window.electronAPI = api;
}

const view = (onUse = vi.fn()) =>
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <UsbRadioPreset onUse={onUse} />
    </NextIntlClientProvider>,
  );

const sidecar = (name: string, running: boolean) => ({ name, running, starts: 1, lastExitCode: null });

describe("UsbRadioPreset", () => {
  it("fills the UDP listen endpoint where the ground link sends", async () => {
    withRadio({
      bundled: true,
      sidecars: [sidecar("ados-radiod", true), sidecar("ados-linkd", true)],
      mavlink: { host: "127.0.0.1", port: 14550 },
    });
    const onUse = vi.fn();
    view(onUse);
    await waitFor(() => expect(screen.getByText("USB radio (local)")).toBeTruthy());
    expect(screen.getByText("Running")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Use" }));
    expect(onUse).toHaveBeenCalledWith({ host: "127.0.0.1", port: 14550, mode: "listen" });
  });

  it("says starting while a service is down", async () => {
    withRadio({
      bundled: true,
      sidecars: [sidecar("ados-radiod", true), sidecar("ados-linkd", false)],
      mavlink: { host: "127.0.0.1", port: 14550 },
    });
    view();
    await waitFor(() => expect(screen.getByText("Starting")).toBeTruthy());
  });

  it("renders nothing without a bundled radio or outside the desktop app", async () => {
    withRadio({ bundled: false, sidecars: [], mavlink: { host: "127.0.0.1", port: 14550 } });
    const { container } = view();
    await Promise.resolve();
    expect(container.textContent).toBe("");
    cleanup();
    delete window.electronAPI;
    expect(view().container.textContent).toBe("");
  });
});

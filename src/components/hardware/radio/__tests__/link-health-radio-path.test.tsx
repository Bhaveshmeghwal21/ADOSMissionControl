/**
 * @license GPL-3.0-only
 *
 * The Link card names the radio path (kernel driver, or the userspace driver
 * with its version) only once the radio reports it.
 */

import { describe, it, expect } from "vitest";
import { NextIntlClientProvider } from "next-intl";
import { render, screen } from "@testing-library/react";

import messages from "../../../../../locales/en.json";
import { LinkHealthCard } from "../LinkHealthCard";

function renderCard(radioBackend: string | null, radiodVersion: string | null) {
  return render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <LinkHealthCard
        topology={null}
        linkState="connected"
        showBrownoutWarning={false}
        pollError={null}
        rssiDbm={null}
        bitrateMbps={null}
        channel={null}
        freqMhz={null}
        bandwidthMhz={null}
        fecRecovered={null}
        fecLost={null}
        driver={null}
        iface={null}
        radioBackend={radioBackend}
        radiodVersion={radiodVersion}
      />
    </NextIntlClientProvider>,
  );
}

describe("LinkHealthCard · radio path", () => {
  it("shows no radio path before the radio reports one", () => {
    renderCard(null, null);
    expect(screen.queryByText("Radio path")).toBeNull();
  });

  it("names the userspace driver with its version", () => {
    renderCard("userspace", "0.3.1");
    expect(screen.getByText("Userspace driver 0.3.1")).toBeInTheDocument();
  });

  it("names the kernel driver", () => {
    renderCard("kernel", null);
    expect(screen.getByText("Kernel driver")).toBeInTheDocument();
  });
});

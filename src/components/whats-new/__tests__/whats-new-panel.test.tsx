/**
 * @vitest-environment jsdom
 * @license GPL-3.0-only
 *
 * The "What's new" panel: renders published entries with their HTML
 * sanitised, and says plainly when the feed cannot load. Runs under jsdom:
 * DOMPurify needs a spec-faithful HTML parser to strip what it strips.
 */

import { describe, it, expect } from "vitest";
import { NextIntlClientProvider } from "next-intl";
import { render, screen } from "@testing-library/react";

import { WhatsNewPanel, type WhatsNewFeed } from "../WhatsNewPanel";
import { parseWhatsNew } from "@/lib/whats-new";

const messages = {
  whatsNew: {
    title: "What's new",
    button: "What's new",
    buttonUnread: "What's new (unread updates)",
    loading: "Loading updates…",
    error: "Can't load updates right now",
    empty: "No updates yet",
    openChangelog: "Open the full changelog",
  },
};

function renderPanel(feed: WhatsNewFeed) {
  return render(
    <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
      <WhatsNewPanel feed={feed} />
    </NextIntlClientProvider>,
  );
}

describe("WhatsNewPanel", () => {
  it("renders entries newest first with sanitised bodies", () => {
    const entries = parseWhatsNew({
      entries: [
        {
          id: "a",
          repo: "ADOSMissionControlGCS",
          version: "1.4.0",
          title: "Older release",
          publishedAt: Date.UTC(2026, 10, 1),
          bodyHtml: "<p>Older notes</p>",
        },
        {
          id: "b",
          repo: null,
          version: "1.5.0",
          title: "Newer release",
          publishedAt: Date.UTC(2026, 11, 1),
          bodyHtml: '<p>Remote access</p><img src="x" onerror="alert(1)"><script>alert(2)</script>',
        },
        { id: "bad", title: 3 },
      ],
    });
    const { container } = renderPanel({ status: "ready", entries });

    const titles = screen.getAllByText(/release$/).map((n) => n.textContent);
    expect(titles).toEqual(["Newer release", "Older release"]);
    expect(screen.getByText("Remote access")).toBeTruthy();
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("img")?.getAttribute("onerror")).toBeNull();
    expect(screen.getByText("Open the full changelog").closest("a")?.getAttribute("href")).toBe(
      "https://altnautica.com/changelog",
    );
  });

  it("says the feed cannot load and links to the changelog", () => {
    renderPanel({ status: "error" });
    expect(screen.getByText("Can't load updates right now")).toBeTruthy();
    expect(screen.getByText("Open the full changelog").closest("a")?.getAttribute("href")).toBe(
      "https://altnautica.com/changelog",
    );
  });
});

/**
 * The global error page replaces the root layout, so it renders outside the
 * locale provider. A translation hook there throws and takes every route
 * down, so it must render without one.
 */

import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, render } from "@testing-library/react";

import GlobalError from "@/app/global-error";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("root providers without an intl context", () => {
  it("renders the global error page", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { getByText } = render(<GlobalError error={new Error("boom")} reset={() => {}} />, {
      container: document.createElement("div"),
    });
    spy.mockRestore();
    expect(getByText(/something went wrong/i)).toBeTruthy();
  });
});

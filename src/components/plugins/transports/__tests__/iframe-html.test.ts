/**
 * @license GPL-3.0-only
 */
import { describe, it, expect } from "vitest";

import { buildIframeHtml } from "../iframe-html";

describe("buildIframeHtml", () => {
  it("inlines the bundle as a module and escapes a closing script tag", () => {
    const html = buildIframeHtml('const s = "</script>";');
    expect(html).toContain('<script type="module">');
    expect(html).toContain("<!doctype html>");
    // The literal closing tag inside the bundle must be escaped so it
    // does not terminate the inline module early.
    expect(html).not.toContain('"</script>"');
    expect(html).toContain("<\\/script>");
  });

  it("declares the plugin frame policy so the frame cannot reach the network", () => {
    // A blob: frame inherits the app's CSP, and the app must allow bare
    // http:/ws: to reach LAN agents. Only the in-document policy pins the
    // frame to connect-src 'none'.
    const html = buildIframeHtml("export const x = 1;");
    expect(html).toContain('http-equiv="Content-Security-Policy"');
    expect(html).toContain("connect-src 'none'");
    expect(html).toContain("default-src 'none'");
    expect(html).not.toContain("unsafe-eval");
    // The policy must precede the inline module, or the module runs unpoliced.
    expect(html.indexOf("Content-Security-Policy")).toBeLessThan(
      html.indexOf("<script"),
    );
  });
});

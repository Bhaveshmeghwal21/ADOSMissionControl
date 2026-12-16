/**
 * @module plugins/transports/iframe-html
 * @description The HTML shell a plugin's GCS bundle runs in. The build emits
 * an ESM module (`gcs/plugin.bundle.js`) which a browser cannot execute as a
 * document, so the sandboxed iframe (`allow-scripts`, no `allow-same-origin`,
 * loaded from a null-origin `blob:` URL) needs an HTML page that inlines the
 * module. The plugin's `definePlugin(...)` boots on module load and creates
 * its own mount node under `document.body`, so the shell only needs a body.
 *
 * @license GPL-3.0-only
 */

import { PLUGIN_FRAME_HEAD } from "@/lib/plugins/iframe-csp";

/**
 * Wrap an ESM plugin bundle in a minimal HTML document the sandboxed
 * iframe can load and execute. The `</script` escape keeps a bundle that
 * happens to contain that byte sequence (in a string literal) from
 * closing the inline module early.
 *
 * The document starts its head with the shared plugin-frame policy and guard
 * script from `plugins/iframe-csp`. The frame is a `blob:` document, which
 * inherits the app's policy — and the app has to allow bare `http:`/`ws:` in
 * `connect-src` to reach LAN agents, so inheritance alone leaves a sandboxed
 * plugin with full outbound network reach. The in-document policy pins it to
 * `connect-src 'none'`, and the guard removes WebRTC, which CSP does not
 * govern.
 */
export function buildIframeHtml(bundleJs: string): string {
  const safe = bundleJs.replace(/<\/(script)/gi, "<\\/$1");
  return [
    "<!doctype html>",
    '<html lang="en">',
    "<head>",
    PLUGIN_FRAME_HEAD,
    '<meta charset="utf-8">',
    '<meta name="color-scheme" content="dark light">',
    "<style>html,body{margin:0;padding:0;height:100%;background:transparent;overflow:hidden}</style>",
    "</head>",
    "<body>",
    `<script type="module">\n${safe}\n</script>`,
    "</body>",
    "</html>",
  ].join("");
}

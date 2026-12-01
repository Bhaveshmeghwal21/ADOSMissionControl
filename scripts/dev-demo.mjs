/**
 * Start the dev server in demo mode on port 4000. Plain Node so the npm script
 * runs the same under cmd.exe, PowerShell and POSIX sh. Extra arguments are
 * passed through to `next dev`.
 *
 * @license GPL-3.0-only
 */

import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const next = require.resolve("next/dist/bin/next");

const child = spawn(
  process.execPath,
  [next, "dev", "--turbo", "--port", "4000", ...process.argv.slice(2)],
  { stdio: "inherit", env: { ...process.env, NEXT_PUBLIC_DEMO_MODE: "true" } },
);

child.on("exit", (code, signal) => {
  process.exit(code ?? (signal ? 1 : 0));
});

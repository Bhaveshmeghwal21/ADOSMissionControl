/**
 * Copy Cesium's static build into public/cesium. Plain Node so the npm script
 * runs the same under cmd.exe, PowerShell and POSIX sh.
 *
 * @license GPL-3.0-only
 */

import { cpSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dest = join(root, "public", "cesium");

rmSync(dest, { recursive: true, force: true });
cpSync(join(root, "node_modules", "cesium", "Build", "Cesium"), dest, { recursive: true });

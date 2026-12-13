#!/usr/bin/env node
/**
 * Fill `build/radio/<platform>-<arch>/` with the USB radio sidecars the
 * desktop app bundles (electron-builder.yml `extraResources`):
 *
 * - `ados-radiod`, the radio driver, from its release pinned in
 *   `radio-sidecars.json`, checked against that release's SHA256SUMS (on Linux
 *   also the desktop udev rule from the same release);
 * - `mediamtx`, from its pinned release, checked against its checksums file;
 * - `ados-linkd` and `ados-wfb-plane`, built from the drone agent source by the
 *   release job, copied from `--agent-target-dir/<target>/release/`.
 *
 * Usage: node scripts/fetch-radio-sidecars.mjs --platform <mac|win|linux>
 *          --arch <x64|arm64> --agent-target-dir <cargo target dir>
 * @license GPL-3.0-only
 */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { copyFileSync, chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** Rust target, mediamtx asset and executable suffix per electron-builder
 *  `${os}-${arch}`. */
export const PLATFORMS = {
  "win-x64": { target: "x86_64-pc-windows-msvc", mediamtx: "windows_amd64.zip", exe: ".exe" },
  "mac-x64": { target: "x86_64-apple-darwin", mediamtx: "darwin_amd64.tar.gz", exe: "" },
  "mac-arm64": { target: "aarch64-apple-darwin", mediamtx: "darwin_arm64.tar.gz", exe: "" },
  "linux-x64": { target: "x86_64-unknown-linux-gnu", mediamtx: "linux_amd64.tar.gz", exe: "" },
  "linux-arm64": { target: "aarch64-unknown-linux-gnu", mediamtx: "linux_arm64.tar.gz", exe: "" },
};

/** The udev rule the Linux app installs for the logged-in user. */
export const UDEV_RULE = "70-ados-radiod-desktop.rules";

/** The digest a `sha256sum`-format list gives `name`, or null. */
export function digestFor(sums, name) {
  for (const line of sums.split(/\r?\n/)) {
    const [digest, file] = line.trim().split(/\s+/);
    if (file && file.replace(/^\*/, "") === name && /^[0-9a-f]{64}$/i.test(digest)) {
      return digest.toLowerCase();
    }
  }
  return null;
}

/** Download URLs and file names for one platform under `pins`. */
export function plan(key, pins) {
  const p = PLATFORMS[key];
  if (!p) throw new Error(`unknown platform ${key}; one of ${Object.keys(PLATFORMS).join(", ")}`);
  const radiod = `https://github.com/altnautica/ADOSRadioDriver/releases/download/v${pins.radiod}`;
  const mtx = `https://github.com/bluenviron/mediamtx/releases/download/v${pins.mediamtx}`;
  return {
    target: p.target,
    exe: p.exe,
    radiodSums: `${radiod}/SHA256SUMS`,
    radiodAsset: `ados-radiod-${p.target}${p.exe}`,
    radiodBase: radiod,
    udev: key.startsWith("linux-") ? UDEV_RULE : null,
    mediamtxSums: `${mtx}/checksums.sha256`,
    mediamtxAsset: `mediamtx_v${pins.mediamtx}_${p.mediamtx}`,
    mediamtxBase: mtx,
  };
}

/** The tar that reads the archive: Windows' own bsdtar there (it reads the
 *  zip; a Git for Windows GNU tar earlier on PATH does not), `tar` elsewhere. */
export function tarCommand(platform, env) {
  return platform === "win32" ? join(env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe") : "tar";
}

async function download(url) {
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

async function verified(base, name, sums) {
  const want = digestFor(sums, name);
  if (!want) throw new Error(`${name} is not in the checksum list`);
  const bytes = await download(`${base}/${name}`);
  const got = createHash("sha256").update(bytes).digest("hex");
  if (got !== want) throw new Error(`${name}: SHA-256 ${got}, expected ${want}`);
  return bytes;
}

function argValue(args, flag) {
  const i = args.indexOf(flag);
  if (i < 0 || !args[i + 1]) throw new Error(`missing ${flag}`);
  return args[i + 1];
}

async function main(args) {
  const key = `${argValue(args, "--platform")}-${argValue(args, "--arch")}`;
  const agentTarget = resolve(argValue(args, "--agent-target-dir"));
  const pins = JSON.parse(readFileSync(join(root, "radio-sidecars.json"), "utf8"));
  const p = plan(key, pins);
  const out = join(root, "build", "radio", key);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });

  const radiodSums = (await download(p.radiodSums)).toString("utf8");
  writeFileSync(join(out, `ados-radiod${p.exe}`), await verified(p.radiodBase, p.radiodAsset, radiodSums));
  if (p.udev) writeFileSync(join(out, p.udev), await verified(p.radiodBase, p.udev, radiodSums));

  const mtxSums = (await download(p.mediamtxSums)).toString("utf8");
  const archive = await verified(p.mediamtxBase, p.mediamtxAsset, mtxSums);
  const scratch = mkdtempSync(join(tmpdir(), "mediamtx-"));
  try {
    const file = join(scratch, p.mediamtxAsset);
    writeFileSync(file, archive);
    execFileSync(tarCommand(process.platform, process.env), ["-xf", file, "-C", scratch, `mediamtx${p.exe}`]);
    copyFileSync(join(scratch, `mediamtx${p.exe}`), join(out, `mediamtx${p.exe}`));
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }

  for (const bin of ["ados-linkd", "ados-wfb-plane"]) {
    copyFileSync(join(agentTarget, p.target, "release", `${bin}${p.exe}`), join(out, `${bin}${p.exe}`));
  }
  if (!p.exe) {
    for (const bin of ["ados-radiod", "mediamtx", "ados-linkd", "ados-wfb-plane"]) chmodSync(join(out, bin), 0o755);
  }
  console.log(`radio sidecars for ${key} in ${out}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(`fetch-radio-sidecars: ${e.message}`);
    process.exit(1);
  });
}

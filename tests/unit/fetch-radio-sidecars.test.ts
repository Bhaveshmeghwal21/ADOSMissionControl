import { describe, expect, it } from "vitest";

import { digestFor, plan, tarCommand, PLATFORMS, UDEV_RULE } from "../../scripts/fetch-radio-sidecars.mjs";

const PINS = { radiod: "0.1.0", agent: "0.124.38", mediamtx: "1.22.1" };
const A = "a".repeat(64);
const B = "B".repeat(64);

describe("fetch-radio-sidecars", () => {
  it("reads exactly the named file's digest from a checksum list", () => {
    const sums = `${A}  ados-radiod-x86_64-pc-windows-msvc.exe\n${B} *ados-radiod-aarch64-apple-darwin\nnot-a-digest  mediamtx.zip\n`;
    expect(digestFor(sums, "ados-radiod-x86_64-pc-windows-msvc.exe")).toBe(A);
    expect(digestFor(sums, "ados-radiod-aarch64-apple-darwin")).toBe(B.toLowerCase());
    expect(digestFor(sums, "ados-radiod-x86_64-pc-windows-msvc")).toBeNull();
    expect(digestFor(sums, "mediamtx.zip")).toBeNull();
  });

  it("names the release assets for every bundled platform", () => {
    const win = plan("win-x64", PINS);
    expect(win.radiodAsset).toBe("ados-radiod-x86_64-pc-windows-msvc.exe");
    expect(win.mediamtxAsset).toBe("mediamtx_v1.22.1_windows_amd64.zip");
    expect(win.radiodSums).toBe("https://github.com/altnautica/ADOSRadioDriver/releases/download/v0.1.0/SHA256SUMS");
    expect(win.udev).toBeNull();
    expect(plan("linux-x64", PINS).udev).toBe(UDEV_RULE);
    expect(plan("mac-arm64", PINS).mediamtxAsset).toBe("mediamtx_v1.22.1_darwin_arm64.tar.gz");
    expect(Object.keys(PLATFORMS)).toEqual(["win-x64", "mac-x64", "mac-arm64", "linux-x64", "linux-arm64"]);
    expect(() => plan("win-arm64", PINS)).toThrow(/unknown platform/);
  });

  it("extracts with Windows' own tar on Windows", () => {
    expect(tarCommand("win32", { SystemRoot: "D:\\Win" })).toMatch(/^D:\\Win[\\/]System32[\\/]tar\.exe$/);
    expect(tarCommand("linux", {})).toBe("tar");
  });
});

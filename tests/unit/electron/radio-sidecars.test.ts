/**
 * The USB radio sidecars: which binaries make a bundle, how each runs under
 * the job helper, restart on exit with no cap, and a clean stop.
 *
 * @license GPL-3.0-only
 */

import { EventEmitter } from "events";
import path from "path";
import { describe, it, expect, vi, afterEach } from "vitest";

vi.mock("electron", () => ({ app: { isPackaged: false }, ipcMain: { handle: vi.fn() } }));

import {
  RESTART_DELAY_MS,
  RadioSidecars,
  parseBindReport,
  sidecarEnv,
  sidecarSpecs,
  udevInstallCommand,
  UDEV_RULE,
  type SidecarSpec,
} from "../../../electron/radio-sidecars";

const ENV = {} as NodeJS.ProcessEnv;

class FakeChild extends EventEmitter {
  stdin = { end: vi.fn() };
  kill = vi.fn();
}

afterEach(() => vi.useRealTimers());

describe("sidecarSpecs", () => {
  const dir = path.join("res", "radio");

  it("runs the driver then the link, each under the job helper", () => {
    const specs = sidecarSpecs(dir, "win32", () => true)!;
    const helper = path.join(dir, "ados-linkd.exe");
    expect(specs.map((s) => s.name)).toEqual(["ados-radiod", "ados-linkd"]);
    expect(specs[0]).toEqual({
      name: "ados-radiod",
      program: helper,
      args: ["win-job", path.join(dir, "ados-radiod.exe"), "serve"],
    });
    expect(specs[1].args).toEqual(["win-job", helper, "--mavlink", "127.0.0.1:14550"]);
  });

  it("is no bundle unless every binary is there", () => {
    const missingPlane = (p: string) => !p.includes("ados-wfb-plane");
    expect(sidecarSpecs(dir, "linux", missingPlane)).toBeNull();
    expect(sidecarSpecs(dir, "linux", () => true)![0].args[1]).toBe(path.join(dir, "ados-radiod"));
  });
});

describe("udevInstallCommand", () => {
  const dst = `/etc/udev/rules.d/${UDEV_RULE}`;

  it("installs the bundled rule on Linux only while it is missing", () => {
    const cmd = udevInstallCommand("/opt/app/radio", "linux", (p) => p !== dst)!;
    expect(cmd.slice(0, 3)).toEqual(["pkexec", "sh", "-c"]);
    expect(cmd[3]).toContain(`'${path.join("/opt/app/radio", UDEV_RULE)}' '${dst}'`);
    expect(cmd[3]).toContain("udevadm trigger");
    expect(udevInstallCommand("/opt/app/radio", "linux", () => true)).toBeNull();
    expect(udevInstallCommand("/opt/app/radio", "linux", () => false)).toBeNull();
    expect(udevInstallCommand("/opt/app/radio", "darwin", (p) => p !== dst)).toBeNull();
  });
});

describe("sidecarEnv", () => {
  it("puts the radio directory first on PATH and names it the binaries directory", () => {
    const env = sidecarEnv("R", { Path: "A", OTHER: "x" } as unknown as NodeJS.ProcessEnv);
    expect(env.Path).toBe(`R${path.delimiter}A`);
    expect(env.ADOS_BIN_DIR).toBe("R");
    expect(env.OTHER).toBe("x");
    expect(sidecarEnv("R", ENV).PATH).toBe("R");
  });
});

describe("parseBindReport", () => {
  it("takes the last JSON line, and anything else is a failed bind", () => {
    expect(parseBindReport('log\n{"paired":true,"drone_version":"v","fingerprint":"ab"}\n')).toEqual({
      paired: true,
      drone_version: "v",
      fingerprint: "ab",
    });
    expect(parseBindReport('{"paired":false,"error":"no drone"}')).toEqual({ paired: false, error: "no drone" });
    expect(parseBindReport("").paired).toBe(false);
    expect(parseBindReport('{"nope":1}').paired).toBe(false);
  });
});

describe("RadioSidecars", () => {
  const specs: SidecarSpec[] = [{ name: "a", program: "p", args: [] }];

  it("starts a sidecar again after it exits, every time", () => {
    vi.useFakeTimers();
    const children: FakeChild[] = [];
    const sup = new RadioSidecars(specs, ENV, () => {
      const c = new FakeChild();
      children.push(c);
      return c as never;
    });
    sup.start();
    for (let i = 0; i < 5; i += 1) {
      children.at(-1)!.emit("exit", 1);
      expect(sup.current().sidecars[0]).toMatchObject({ running: false, lastExitCode: 1 });
      vi.advanceTimersByTime(RESTART_DELAY_MS);
    }
    expect(children).toHaveLength(6);
    expect(sup.current().sidecars[0]).toMatchObject({ running: true, starts: 6 });
  });

  it("retries a sidecar that could not be spawned", () => {
    vi.useFakeTimers();
    let calls = 0;
    const sup = new RadioSidecars(specs, ENV, () => {
      calls += 1;
      if (calls === 1) throw new Error("ENOENT");
      return new FakeChild() as never;
    });
    sup.start();
    expect(sup.current().sidecars[0].running).toBe(false);
    vi.advanceTimersByTime(RESTART_DELAY_MS);
    expect(sup.current().sidecars[0].running).toBe(true);
  });

  it("stops: closes each pipe, kills each helper and restarts nothing", () => {
    vi.useFakeTimers();
    const children: FakeChild[] = [];
    const sup = new RadioSidecars(specs, ENV, () => {
      const c = new FakeChild();
      children.push(c);
      return c as never;
    });
    sup.start();
    sup.stop();
    expect(children[0].stdin.end).toHaveBeenCalled();
    expect(children[0].kill).toHaveBeenCalled();
    children[0].emit("exit", null);
    vi.advanceTimersByTime(RESTART_DELAY_MS * 3);
    expect(children).toHaveLength(1);
  });

  it("stands a sidecar down for the work, then starts it again", async () => {
    const children: FakeChild[] = [];
    const sup = new RadioSidecars(specs, ENV, () => {
      const c = new FakeChild();
      c.kill.mockImplementation(() => c.emit("exit", null));
      children.push(c);
      return c as never;
    });
    sup.start();
    const during = await sup.without("a", async () => sup.current().sidecars[0].running);
    expect(during).toBe(false);
    expect(children).toHaveLength(2);
    expect(sup.current().sidecars[0].running).toBe(true);
  });

  it("reports no bundle and runs nothing without the binaries", () => {
    const spawnFn = vi.fn();
    const sup = new RadioSidecars(null, ENV, spawnFn);
    sup.start();
    expect(spawnFn).not.toHaveBeenCalled();
    expect(sup.current()).toMatchObject({ bundled: false, sidecars: [] });
  });
});

import { spawn, spawnSync, type ChildProcess } from "child_process";
import { app, ipcMain, type BrowserWindow } from "electron";
import fs from "fs";
import path from "path";
import { fromMainFrame } from "./ipc-guard";

/**
 * The USB radio sidecars of the desktop app: the radio driver daemon
 * (`ados-radiod serve`) and the desktop ground link (`ados-linkd`), which
 * sends the vehicle's MAVLink to `127.0.0.1:14550` and serves video over WHEP
 * from its media server on `127.0.0.1:8889`.
 *
 * Each runs under `ados-linkd win-job`, which ends it when the app's pipe to
 * the helper closes (the app quit or crashed) and, on Windows, holds it in a
 * kill-on-close job object. A sidecar that exits is started again after
 * {@link RESTART_DELAY_MS}, with no attempt cap. The binaries ship under the
 * app's `resources/radio/`; an app built without them runs no sidecars.
 */

/** Delay before a sidecar that exited is started again. */
export const RESTART_DELAY_MS = 2000;

/** Where vehicle MAVLink arrives for the app's UDP connection. */
export const LOCAL_MAVLINK = { host: "127.0.0.1", port: 14550 } as const;

export interface SidecarSpec {
  name: string;
  program: string;
  args: string[];
}

export interface SidecarStatus {
  name: string;
  running: boolean;
  starts: number;
  lastExitCode: number | null;
}

/** How a desktop bind ended, as `ados-linkd bind` reports it. */
export interface BindResult {
  paired: boolean;
  drone_version?: string;
  fingerprint?: string;
  error?: string;
}

/** The last JSON line of `ados-linkd bind`'s output as a result; a missing or
 *  unreadable report is a failed bind. */
export function parseBindReport(stdout: string): BindResult {
  const last = stdout.trim().split(/\r?\n/).pop() ?? "";
  try {
    const r = JSON.parse(last) as unknown;
    if (r && typeof r === "object" && "paired" in r && typeof r.paired === "boolean") {
      return r as BindResult;
    }
  } catch {
    // fall through
  }
  return { paired: false, error: "the bind gave no result" };
}

export interface RadioStatus {
  bundled: boolean;
  sidecars: SidecarStatus[];
  mavlink: typeof LOCAL_MAVLINK;
}

/** The sidecars to run from `dir`, or null when the radio binaries are not
 *  all there. The driver comes first so the link finds its socket. */
export function sidecarSpecs(
  dir: string,
  platform: NodeJS.Platform,
  exists: (p: string) => boolean = fs.existsSync,
): SidecarSpec[] | null {
  const suffix = platform === "win32" ? ".exe" : "";
  const bin = (name: string) => path.join(dir, `${name}${suffix}`);
  const needed = ["ados-radiod", "ados-linkd", "ados-wfb-plane", "mediamtx"].map(bin);
  if (!needed.every(exists)) return null;
  const helper = bin("ados-linkd");
  return [
    { name: "ados-radiod", program: helper, args: ["win-job", bin("ados-radiod"), "serve"] },
    {
      name: "ados-linkd",
      program: helper,
      args: ["win-job", helper, "--mavlink", `${LOCAL_MAVLINK.host}:${LOCAL_MAVLINK.port}`],
    },
  ];
}

/** The udev rule that lets the logged-in user open the radio on Linux. */
export const UDEV_RULE = "70-ados-radiod-desktop.rules";
const UDEV_DIR = "/etc/udev/rules.d";

/** On Linux, the privileged command that installs the bundled udev rule and
 *  applies it, or null when it is installed already or not bundled. */
export function udevInstallCommand(
  dir: string,
  platform: NodeJS.Platform,
  exists: (p: string) => boolean = fs.existsSync,
): string[] | null {
  const src = path.join(dir, UDEV_RULE);
  const dst = `${UDEV_DIR}/${UDEV_RULE}`;
  if (platform !== "linux" || !exists(src) || exists(dst)) return null;
  const script = `install -m 0644 '${src}' '${dst}' && udevadm control --reload-rules && udevadm trigger --subsystem-match=usb`;
  return ["pkexec", "sh", "-c", script];
}

/** The sidecars' environment: the radio directory as the binaries directory
 *  (the link finds its plane binary there) and first on PATH (the media
 *  server is found by name). */
export function sidecarEnv(dir: string, base: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const pathKey = Object.keys(base).find((k) => k.toUpperCase() === "PATH") ?? "PATH";
  const current = base[pathKey];
  return {
    ...base,
    ADOS_BIN_DIR: dir,
    [pathKey]: current ? `${dir}${path.delimiter}${current}` : dir,
  };
}

type Spawn = (spec: SidecarSpec, env: NodeJS.ProcessEnv) => ChildProcess;

const defaultSpawn: Spawn = (spec, env) =>
  spawn(spec.program, spec.args, {
    env,
    // The helper ends the sidecar when this pipe closes.
    stdio: ["pipe", "inherit", "inherit"],
    windowsHide: true,
  });

/** Runs the sidecars and starts each again whenever it exits. */
export class RadioSidecars {
  private readonly children = new Map<string, ChildProcess>();
  private readonly status = new Map<string, SidecarStatus>();
  private readonly timers = new Set<NodeJS.Timeout>();
  private stopped = false;
  private readonly paused = new Set<string>();

  constructor(
    private readonly specs: SidecarSpec[] | null,
    private readonly env: NodeJS.ProcessEnv,
    private readonly spawnFn: Spawn = defaultSpawn,
  ) {}

  start(): void {
    for (const spec of this.specs ?? []) {
      this.status.set(spec.name, { name: spec.name, running: false, starts: 0, lastExitCode: null });
      this.run(spec);
    }
  }

  private run(spec: SidecarSpec): void {
    if (this.stopped || this.paused.has(spec.name)) return;
    const st = this.status.get(spec.name)!;
    let child: ChildProcess;
    try {
      child = this.spawnFn(spec, this.env);
    } catch (err) {
      console.error(`[radio] ${spec.name} did not start:`, err);
      this.later(spec);
      return;
    }
    st.running = true;
    st.starts += 1;
    this.children.set(spec.name, child);
    let ended = false;
    const end = (code: number | null) => {
      if (ended) return;
      ended = true;
      st.running = false;
      st.lastExitCode = code;
      this.children.delete(spec.name);
      if (!this.stopped && !this.paused.has(spec.name)) {
        console.warn(`[radio] ${spec.name} exited (${code}); restarting`);
        this.later(spec);
      }
    };
    child.on("exit", (code) => end(code));
    child.on("error", (err) => {
      console.error(`[radio] ${spec.name}:`, err);
      end(null);
    });
  }

  private later(spec: SidecarSpec): void {
    const t = setTimeout(() => {
      this.timers.delete(t);
      this.run(spec);
    }, RESTART_DELAY_MS);
    this.timers.add(t);
  }

  /** Run `work` with sidecar `name` stopped, then start it again. */
  async without<T>(name: string, work: () => Promise<T>): Promise<T> {
    const spec = this.specs?.find((s) => s.name === name);
    if (!spec) return work();
    this.paused.add(name);
    const child = this.children.get(name);
    if (child) {
      const exited = new Promise<void>((resolve) => child.once("exit", () => resolve()));
      child.stdin?.end();
      child.kill();
      await exited;
    }
    try {
      return await work();
    } finally {
      this.paused.delete(name);
      this.run(spec);
    }
  }

  current(): RadioStatus {
    return {
      bundled: this.specs !== null,
      sidecars: [...this.status.values()].map((s) => ({ ...s })),
      mavlink: LOCAL_MAVLINK,
    };
  }

  /** Stop restarting and end every sidecar: the closed pipe ends it through
   *  its helper, and the helper itself is killed. */
  stop(): void {
    this.stopped = true;
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
    for (const child of this.children.values()) {
      child.stdin?.end();
      child.kill();
    }
    this.children.clear();
  }
}

let sidecars: RadioSidecars | null = null;
let binding = false;

/** One `ados-linkd bind` under the job helper; its report from standard
 *  output. */
function runBind(dir: string): Promise<BindResult> {
  const linkd = path.join(dir, process.platform === "win32" ? "ados-linkd.exe" : "ados-linkd");
  return new Promise((resolve) => {
    const child = spawn(linkd, ["win-job", linkd, "bind"], {
      env: sidecarEnv(dir, process.env),
      stdio: ["pipe", "pipe", "inherit"],
      windowsHide: true,
    });
    let out = "";
    child.stdout?.on("data", (d: Buffer) => (out += d.toString()));
    child.on("error", (err) => resolve({ paired: false, error: String(err) }));
    child.on("exit", () => resolve(parseBindReport(out)));
  });
}

/** The bundled radio directory: `resources/radio` in a packaged app, the
 *  `ADOS_RADIO_DIR` override in development. */
function radioDir(): string | null {
  if (app.isPackaged) return path.join(process.resourcesPath, "radio");
  return process.env.ADOS_RADIO_DIR || null;
}

/** Start the sidecars (when the app carries them) and answer `radio:status`
 *  to the main window's own frame. Demo mode runs none. */
export function setupRadioSidecars(window: BrowserWindow, port: number, demo: boolean): void {
  const dir = demo ? null : radioDir();
  const udev = dir ? udevInstallCommand(dir, process.platform) : null;
  if (udev) {
    // One authentication prompt the first time; without the rule the driver
    // cannot open the radio as this user.
    const r = spawnSync(udev[0], udev.slice(1), { stdio: "inherit" });
    if (r.status !== 0) console.warn("[radio] udev rule not installed; the radio stays closed to this user");
  }
  sidecars = new RadioSidecars(dir ? sidecarSpecs(dir, process.platform) : null, sidecarEnv(dir ?? "", process.env));
  sidecars.start();
  ipcMain.handle("radio:status", (e): RadioStatus => {
    if (!fromMainFrame(e, window, port)) throw new Error("radio:status: unauthorized sender");
    return sidecars!.current();
  });
  ipcMain.handle("radio:bind", async (e): Promise<BindResult> => {
    if (!fromMainFrame(e, window, port)) throw new Error("radio:bind: unauthorized sender");
    if (!dir || !sidecars!.current().bundled) return { paired: false, error: "this build carries no radio" };
    if (binding) return { paired: false, error: "a bind is already running" };
    binding = true;
    try {
      // The bind takes the adapter: the link stands down until it ends.
      return await sidecars!.without("ados-linkd", () => runBind(dir));
    } finally {
      binding = false;
    }
  });
}

/** End the sidecars on quit. */
export function stopRadioSidecars(): void {
  sidecars?.stop();
}

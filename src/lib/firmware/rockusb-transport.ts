/**
 * WebUSB transport for the Rockchip rockusb loader: claims the bulk
 * interface and runs each command as one CBW / data / CSW round trip.
 *
 * A data stage is never re-sent on its own: a timeout clears both bulk
 * endpoints and restarts the whole CBW / data / CSW command, so the
 * command and status framing cannot drift apart.
 *
 * The device handle, endpoints and abort flag stay private to this class;
 * the flasher drives it only through the rockusb commands below.
 *
 * @module firmware/rockusb-transport
 */

/// <reference path="../protocol/web-usb.d.ts" />

import {
  CSW_LENGTH,
  CSW_SIGNATURE,
  LBA_SIZE,
  ROCKUSB_OP,
  buildRockusbCbw,
  lbaCommandBlock,
  type RockusbCommand,
} from "./rockusb-protocol";

/** USB transfer timeout for bulk endpoints, in ms. */
const BULK_TIMEOUT_MS = 30_000;

/** How many times a whole command is run before a timeout is final. */
const COMMAND_ATTEMPTS = 3;

/** Identity returned by READ_FLASH_ID. */
export interface RockchipFlashId {
  /** 5-byte vendor identification string. */
  raw: Uint8Array;
  /** Pretty-printed hex, e.g. "45 4d 4d 43 20". */
  hex: string;
}

export class RockusbTransport {
  private interfaceNumber = 0;
  private epIn = 0;
  private epOut = 0;
  private aborted = false;
  private claimed = false;

  constructor(private readonly device: USBDevice) {}

  /** True once {@link open} found an interface with a bulk-in/bulk-out pair. */
  get hasBulkPair(): boolean {
    return this.epIn !== 0 && this.epOut !== 0;
  }

  /** Stop at the next abort check; an in-flight timeout is then not retried. */
  abort(): void {
    this.aborted = true;
  }

  /** Clear a previous abort before a new prepare or flash. */
  clearAbort(): void {
    this.aborted = false;
  }

  checkAbort(): void {
    if (this.aborted) {
      throw new Error("Flash aborted by user.");
    }
  }

  isTimeout(err: unknown): boolean {
    if (this.aborted) return false;
    // Error and DOMException timeouts both carry the name "TimeoutError".
    return (err instanceof Error || (typeof DOMException !== "undefined" && err instanceof DOMException))
      && err.name === "TimeoutError";
  }

  // ── USB plumbing ───────────────────────────────────────────

  async open(): Promise<void> {
    if (!this.device.opened) await this.device.open();
    if (this.device.configuration === null) {
      await this.device.selectConfiguration(1);
    }
    const conf = this.device.configuration;
    if (!conf) throw new Error("Rockchip device has no USB configuration.");

    // Pick the first interface that exposes both bulk-in and bulk-out
    // endpoints. A board in maskrom may expose only a control surface; it
    // is opened anyway so prepare() can refuse it with instructions.
    let chosen: USBInterface | null = null;
    let bulkIn = 0;
    let bulkOut = 0;
    for (const iface of conf.interfaces) {
      for (const alt of iface.alternates) {
        const inEp = alt.endpoints.find(
          (e) => e.direction === "in" && e.type === "bulk",
        );
        const outEp = alt.endpoints.find(
          (e) => e.direction === "out" && e.type === "bulk",
        );
        if (inEp && outEp) {
          chosen = iface;
          bulkIn = inEp.endpointNumber;
          bulkOut = outEp.endpointNumber;
          break;
        }
      }
      if (chosen) break;
    }

    if (!chosen) {
      // No bulk pair: claim the first interface; prepare() refuses it.
      chosen = conf.interfaces[0] ?? null;
      if (!chosen) {
        throw new Error("Rockchip device exposes no USB interfaces.");
      }
    }

    this.interfaceNumber = chosen.interfaceNumber;
    this.epIn = bulkIn;
    this.epOut = bulkOut;

    if (!chosen.claimed) {
      await this.device.claimInterface(this.interfaceNumber);
      this.claimed = true;
    }
  }

  async release(): Promise<void> {
    try {
      if (this.claimed && this.device.opened) {
        await this.device
          .releaseInterface(this.interfaceNumber)
          .catch(() => {});
        await this.device.close().catch(() => {});
      }
    } catch {
      // Ignore — close failures are normal after a device reset.
    }
    this.claimed = false;
  }

  /** Read and validate the 13-byte command status wrapper. */
  private async readCsw(expectedTag: number, timeoutMs: number): Promise<{
    residue: number;
    status: number;
  }> {
    const result = await this.withTimeout(
      this.device.transferIn(this.epIn, CSW_LENGTH),
      timeoutMs,
      "CSW",
    );
    if (!result.data || result.data.byteLength < CSW_LENGTH) {
      throw new Error("Short CSW from device.");
    }
    const view = result.data;
    const sig = view.getUint32(0, true);
    if (sig !== CSW_SIGNATURE) {
      throw new Error(`Bad CSW signature: 0x${sig.toString(16)}`);
    }
    const tag = view.getUint32(4, true);
    if (tag !== expectedTag) {
      throw new Error(`CSW tag mismatch: expected ${expectedTag}, got ${tag}`);
    }
    return {
      residue: view.getUint32(8, true),
      status: view.getUint8(12),
    };
  }

  private nextTag(): number {
    // 32-bit pseudo-random tag is fine; the protocol just needs it to
    // round-trip from CBW into the matching CSW.
    return (Math.random() * 0xffffffff) >>> 0;
  }

  /**
   * Issue a CBW + optional data + CSW round trip. A timeout anywhere in the
   * round trip clears both bulk endpoints and restarts the whole command
   * with a fresh tag (up to `attempts` runs); a data stage is never re-sent
   * on its own. Every rockusb command used here is idempotent.
   */
  private async runCommand(
    args: RockusbCommand,
    timeoutMs: number = BULK_TIMEOUT_MS,
    attempts: number = COMMAND_ATTEMPTS,
  ): Promise<Uint8Array | null> {
    let lastErr: unknown = null;
    for (let attempt = 0; attempt < attempts; attempt++) {
      this.checkAbort();
      try {
        return await this.runCommandOnce(args, timeoutMs);
      } catch (err) {
        if (!this.isTimeout(err)) throw err;
        lastErr = err;
        await this.device.clearHalt("out", this.epOut).catch(() => {});
        await this.device.clearHalt("in", this.epIn).catch(() => {});
      }
    }
    throw lastErr;
  }

  private async runCommandOnce(args: RockusbCommand, timeoutMs: number): Promise<Uint8Array | null> {
    const tag = this.nextTag();
    const cbw = buildRockusbCbw({
      tag,
      transferLength: args.transferLength,
      direction: args.direction,
      opcode: args.opcode,
      cb: args.cb,
    });

    await this.bulkOut(cbw, timeoutMs);

    let payload: Uint8Array | null = null;
    if (args.direction === "in" && args.transferLength > 0) {
      payload = await this.bulkIn(args.transferLength, timeoutMs);
    } else if (args.direction === "out" && args.data) {
      await this.bulkOut(args.data, timeoutMs);
    }

    const csw = await this.readCsw(tag, timeoutMs);
    if (csw.status !== 0) {
      throw new Error(
        `rockusb command 0x${args.opcode.toString(16)} failed (CSW status ${csw.status}, residue ${csw.residue}).`,
      );
    }
    // Non-zero residue on a status-success CSW means the device transferred
    // fewer bytes than the host requested. For READ/WRITE_LBA this is a
    // silent partial-IO that would corrupt the flashed image; reject it
    // here rather than letting the caller treat the command as successful.
    if (csw.residue !== 0) {
      throw new Error(
        `rockusb command 0x${args.opcode.toString(16)} reported ${csw.residue} bytes residue (expected full transfer of ${args.transferLength}).`,
      );
    }
    if (payload && payload.byteLength !== args.transferLength) {
      throw new Error(
        `rockusb command 0x${args.opcode.toString(16)} returned ${payload.byteLength} of ${args.transferLength} bytes.`,
      );
    }
    return payload;
  }

  /**
   * One bulk transfer with a deadline and no retry: a data stage must never
   * be sent twice inside one command.
   */
  private async bulkOut(data: Uint8Array, timeoutMs: number): Promise<void> {
    // WebUSB transferOut wants a BufferSource backed by ArrayBuffer.
    // Newer lib.dom revisions narrow Uint8Array to ArrayBufferLike (so
    // SharedArrayBuffer-backed views are excluded); every caller passes a
    // view over a plain ArrayBuffer, so narrow the buffer type.
    const result = await this.withTimeout(
      this.device.transferOut(this.epOut, data as Uint8Array<ArrayBuffer>),
      timeoutMs,
      "Bulk OUT",
    );
    if (result.status !== "ok") {
      throw new Error(`Bulk OUT transfer status: ${result.status}`);
    }
  }

  private async bulkIn(length: number, timeoutMs: number): Promise<Uint8Array> {
    const result = await this.withTimeout(
      this.device.transferIn(this.epIn, length),
      timeoutMs,
      "Bulk IN",
    );
    if (result.status !== "ok" || !result.data) {
      throw new Error(`Bulk IN transfer status: ${result.status}`);
    }
    return new Uint8Array(
      result.data.buffer,
      result.data.byteOffset,
      result.data.byteLength,
    );
  }

  private withTimeout<T>(
    promise: Promise<T>,
    ms: number,
    label = "USB transfer",
  ): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        timer = undefined;
        const err = new Error(`${label} timed out after ${ms}ms.`);
        err.name = "TimeoutError";
        reject(err);
      }, ms);
    });
    return Promise.race([promise, timeout]).finally(() => {
      if (timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
      }
    });
  }

  // ── rockusb commands ───────────────────────────────────────

  /** READ_FLASH_ID as a single short probe: a loader answers at once, a maskrom board never. */
  async readFlashId(probeTimeoutMs: number): Promise<RockchipFlashId> {
    const data = await this.runCommand(
      { opcode: ROCKUSB_OP.READ_FLASH_ID, direction: "in", transferLength: 5 },
      probeTimeoutMs,
      1,
    );
    if (!data) throw new Error("READ_FLASH_ID returned no data.");
    const hex = Array.from(data)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join(" ");
    return { raw: data, hex };
  }

  async writeLba(
    startLba: number,
    lbaCount: number,
    payload: Uint8Array,
  ): Promise<void> {
    if (!this.hasBulkPair) {
      throw new Error(
        "Bulk endpoints not initialized. Call prepare() before flash().",
      );
    }
    if (startLba < 0 || startLba > 0xffffffff) {
      throw new Error("startLba exceeds u32 range.");
    }
    if (lbaCount < 0 || lbaCount > 0xffff) {
      throw new Error("lbaCount exceeds u16 range.");
    }
    await this.runCommand({
      opcode: ROCKUSB_OP.WRITE_LBA,
      direction: "out",
      transferLength: payload.byteLength,
      cb: lbaCommandBlock(startLba, lbaCount),
      data: payload,
    });
  }

  /** READ_LBA, used by flash() to read the written image back. */
  async readLba(
    startLba: number,
    lbaCount: number,
  ): Promise<Uint8Array> {
    if (startLba < 0 || startLba > 0xffffffff) {
      throw new Error("startLba exceeds u32 range.");
    }
    if (lbaCount < 0 || lbaCount > 0xffff) {
      throw new Error("lbaCount exceeds u16 range.");
    }
    const data = await this.runCommand({
      opcode: ROCKUSB_OP.READ_LBA,
      direction: "in",
      transferLength: lbaCount * LBA_SIZE,
      cb: lbaCommandBlock(startLba, lbaCount),
    });
    if (!data) throw new Error("READ_LBA returned no data.");
    return data;
  }

  async resetDevice(): Promise<void> {
    const cb = new Uint8Array(15);
    cb.fill(0);
    cb[0] = 0x00; // subcommand: full reset
    // The board drops off the bus as it resets, so one short attempt.
    await this.runCommand(
      { opcode: ROCKUSB_OP.RESET_DEVICE, direction: "none", transferLength: 0, cb },
      5_000,
      1,
    );
  }
}

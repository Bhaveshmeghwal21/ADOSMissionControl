/**
 * Rockchip rockusb in-browser flasher.
 *
 * Talks the Rockchip rockusb loader protocol over WebUSB to write a full
 * system image (.img.gz) to the eMMC of an SBC sitting in loader stage:
 * bulk endpoints expose a SCSI-like command surface (CBW out, data, CSW in).
 * We use READ_FLASH_ID to confirm the loader answers, WRITE_LBA to stream
 * the decompressed image into eMMC, READ_LBA to read it back and compare,
 * then RESET_DEVICE to reboot into the freshly flashed system.
 *
 * A board in maskrom (the SoC ROM, before any loader runs) does not answer
 * rockusb commands, and loading a loader into it needs the SoC-specific
 * DDR-init/usbplug download this client does not implement. prepare()
 * detects that within a few seconds and tells the operator to boot the
 * board into loader mode instead of hanging.
 *
 * Image input is always a gzip-compressed raw disk image (.img.gz). We
 * decompress with pako, slice into 512-byte LBA blocks, and stream the
 * payload into the device. The compressed blob ships with a SHA-256
 * digest and a minisign signature that the calling layer verifies before
 * this flasher ever opens the device.
 *
 * The wire format lives in `rockusb-protocol.ts` and the command round
 * trips in `rockusb-transport.ts`.
 *
 * Writes start at sector 0 of a flat raw image.
 *
 * @module firmware/rockchip-bootrom
 */

/// <reference path="../protocol/web-usb.d.ts" />

import { inflate } from "pako";

import { usbDeviceManager, type UsbDeviceInfo } from "@/lib/usb-device-manager";

import type { FlashProgressCallback } from "@/lib/protocol/firmware/types";

import { LBA_SIZE } from "./rockusb-protocol";
import { RockusbTransport } from "./rockusb-transport";

/**
 * Maximum number of LBAs we ship in a single WRITE_LBA op. The bulk
 * pipe can handle larger transfers but capping this keeps the progress
 * cadence smooth and bounds the time between abort-signal checks.
 */
const WRITE_CHUNK_LBAS = 256; // 256 * 512 = 128 KiB per op

/**
 * Budget for the loader to answer READ_FLASH_ID. A loader answers in
 * milliseconds; a board in maskrom never does.
 */
const PROBE_TIMEOUT_MS = 3_000;

/** Shown when the board does not answer rockusb commands. */
const MASKROM_MESSAGE =
  "The board did not answer as a rockusb loader; it is probably in maskrom mode, which this tool cannot load. " +
  "Boot it into loader mode (hold the recovery key while powering on, or run `reboot loader` on the board), then retry.";

// ── Public API types ─────────────────────────────────────────

/** Options accepted by {@link RockchipBootromFlasher.prepare}. */
export interface RockchipPrepareOptions {
  /** Abort signal honoured while the loader is probed. */
  signal?: AbortSignal;
}

/**
 * Common interface mirrored from {@link FirmwareFlasher} but adapted
 * to image-based flashing. The companion-side flow does not parse an
 * APJ / hex / px4 file; it streams a gzipped raw disk image instead.
 */
export interface SbcImageFlasher {
  prepare(opts?: RockchipPrepareOptions): Promise<void>;
  /** Write the image, read it back and compare, then reset the board. */
  flash(
    image: ArrayBuffer | Uint8Array,
    onProgress: FlashProgressCallback,
    signal?: AbortSignal,
  ): Promise<void>;
  abort(): void;
  dispose(): Promise<void>;
}

// ── Flasher implementation ───────────────────────────────────

export class RockchipBootromFlasher implements SbcImageFlasher {
  readonly method = "rockusb-webusb" as const;

  private readonly usb: RockusbTransport;

  constructor(device: USBDevice) {
    this.usb = new RockusbTransport(device);
  }

  /** WebUSB is gated by the global manager. */
  static isSupported(): boolean {
    return usbDeviceManager.isSupported();
  }

  /** Prompt the user to pick a Rockchip bootrom device. */
  static async requestDevice(): Promise<USBDevice> {
    return usbDeviceManager.requestRockchipDevice();
  }

  /** Already-permitted Rockchip devices, no user prompt. */
  static async getKnownDevices(): Promise<UsbDeviceInfo[]> {
    return usbDeviceManager.getKnownRockchipDevices();
  }

  /**
   * Open the device and confirm a rockusb loader answers on its bulk
   * endpoints. A board in maskrom is refused with instructions. Safe to
   * call twice (idempotent).
   */
  async prepare(opts: RockchipPrepareOptions = {}): Promise<void> {
    this.usb.clearAbort();
    if (opts.signal) {
      opts.signal.addEventListener("abort", () => this.abort(), { once: true });
      this.usb.checkAbort();
    }
    await this.usb.open();
    if (!this.usb.hasBulkPair) throw new Error(MASKROM_MESSAGE);

    // Loader stage probe: a successful READ_FLASH_ID confirms the bulk pipe
    // and the CBW/CSW framing are good. A board in maskrom never answers.
    try {
      await this.usb.readFlashId(PROBE_TIMEOUT_MS);
    } catch (err) {
      if (this.usb.isTimeout(err)) throw new Error(MASKROM_MESSAGE);
      throw err;
    }
  }

  async flash(
    image: ArrayBuffer | Uint8Array,
    onProgress: FlashProgressCallback,
    signal?: AbortSignal,
  ): Promise<void> {
    this.usb.clearAbort();
    if (signal) {
      signal.addEventListener("abort", () => this.abort(), { once: true });
    }

    onProgress({
      phase: "bootloader_init",
      percent: 1,
      message: "Decompressing image...",
    });

    const compressed =
      image instanceof Uint8Array
        ? image
        : new Uint8Array(image as ArrayBuffer);

    let raw: Uint8Array;
    try {
      raw = inflate(compressed);
    } catch (err) {
      throw new Error(
        `Image decompression failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    if (raw.byteLength === 0) {
      throw new Error("Image decompressed to zero bytes.");
    }

    const totalBytes = raw.byteLength;
    const totalLbas = Math.ceil(totalBytes / LBA_SIZE);

    onProgress({
      phase: "chip_detect",
      percent: 3,
      message: `Image size: ${(totalBytes / (1024 * 1024)).toFixed(1)} MB (${totalLbas} sectors)`,
    });

    this.usb.checkAbort();

    // Throttle progress callbacks: emit on >=1% delta OR >=250ms elapsed,
    // plus always emit the first and final tick so the UI starts and
    // settles cleanly. Without throttling a 50 MB image fires ~1,600
    // updates and floods React.
    onProgress({
      phase: "flashing",
      percent: 5,
      message: "Writing image to eMMC...",
      bytesWritten: 0,
      bytesTotal: totalBytes,
    });
    let lastReportedPercent = 5;
    let lastReportedAt = Date.now();

    let writtenLbas = 0;
    while (writtenLbas < totalLbas) {
      this.usb.checkAbort();
      const remaining = totalLbas - writtenLbas;
      const lbaCount = Math.min(WRITE_CHUNK_LBAS, remaining);
      const byteOffset = writtenLbas * LBA_SIZE;
      const byteLen = Math.min(lbaCount * LBA_SIZE, totalBytes - byteOffset);
      let chunk = raw.subarray(byteOffset, byteOffset + byteLen);
      // If the last chunk is short, pad to a whole LBA boundary so the
      // device receives a full sector. eMMC writes are sector-aligned.
      if (chunk.byteLength % LBA_SIZE !== 0) {
        const padded = new Uint8Array(lbaCount * LBA_SIZE);
        padded.set(chunk, 0);
        chunk = padded;
      }

      await this.usb.writeLba(writtenLbas, lbaCount, chunk);

      writtenLbas += lbaCount;
      const bytesWritten = Math.min(writtenLbas * LBA_SIZE, totalBytes);
      const percent = 5 + Math.floor((writtenLbas / totalLbas) * 45);
      const now = Date.now();
      const isFinal = writtenLbas >= totalLbas;
      const percentDelta = percent - lastReportedPercent;
      const elapsedMs = now - lastReportedAt;
      if (isFinal || percentDelta >= 1 || elapsedMs >= 250) {
        onProgress({
          phase: "flashing",
          percent,
          message: `Wrote ${(bytesWritten / (1024 * 1024)).toFixed(1)} / ${(totalBytes / (1024 * 1024)).toFixed(1)} MB`,
          bytesWritten,
          bytesTotal: totalBytes,
          phasePercent: Math.floor((writtenLbas / totalLbas) * 100),
        });
        lastReportedPercent = percent;
        lastReportedAt = now;
      }
    }

    // Read every sector back and compare before the board is reset. The
    // SHA-256 checked before flashing covers the download, not the eMMC.
    lastReportedPercent = 50;
    lastReportedAt = Date.now();
    let verifiedLbas = 0;
    while (verifiedLbas < totalLbas) {
      this.usb.checkAbort();
      const lbaCount = Math.min(WRITE_CHUNK_LBAS, totalLbas - verifiedLbas);
      const byteOffset = verifiedLbas * LBA_SIZE;
      const readBack = await this.usb.readLba(verifiedLbas, lbaCount);
      const expectedLen = Math.min(lbaCount * LBA_SIZE, totalBytes - byteOffset);
      for (let i = 0; i < expectedLen; i++) {
        if (readBack[i] !== raw[byteOffset + i]) {
          throw new Error(`Verification failed at byte ${byteOffset + i} (sector ${verifiedLbas + Math.floor(i / LBA_SIZE)}). The eMMC holds a corrupt image; flash again.`);
        }
      }
      verifiedLbas += lbaCount;
      const bytesVerified = Math.min(verifiedLbas * LBA_SIZE, totalBytes);
      const percent = 50 + Math.floor((verifiedLbas / totalLbas) * 45);
      const now = Date.now();
      if (verifiedLbas >= totalLbas || percent - lastReportedPercent >= 1 || now - lastReportedAt >= 250) {
        onProgress({
          phase: "verifying",
          percent,
          message: `Verified ${(bytesVerified / (1024 * 1024)).toFixed(1)} / ${(totalBytes / (1024 * 1024)).toFixed(1)} MB`,
          bytesWritten: bytesVerified,
          bytesTotal: totalBytes,
          phasePercent: Math.floor((verifiedLbas / totalLbas) * 100),
        });
        lastReportedPercent = percent;
        lastReportedAt = now;
      }
    }

    onProgress({
      phase: "restarting",
      percent: 97,
      message: "Resetting device...",
    });

    await this.usb.resetDevice().catch(() => {
      // RESET_DEVICE is fire-and-forget — the device disappears from
      // the bus before the CSW can complete on some SoCs. Do not raise.
    });

    onProgress({
      phase: "done",
      percent: 100,
      message: "Flash verified. Unplug and re-plug the board to boot the new image.",
    });

    await this.usb.release();
  }

  abort(): void {
    this.usb.abort();
  }

  async dispose(): Promise<void> {
    await this.usb.release();
  }
}

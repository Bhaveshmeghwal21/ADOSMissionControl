/**
 * Rockchip rockusb wire format: USB ids, opcodes, and the USB Mass Storage
 * command block wrapper (CBW) the loader takes on bulk-OUT before each
 * command. Pure framing with no device access; the transport in
 * `rockusb-transport.ts` sends it.
 *
 * @module firmware/rockusb-protocol
 */

/// <reference path="../protocol/web-usb.d.ts" />

// ── Rockchip USB IDs ─────────────────────────────────────────

/** Vendor id reported by every Rockchip SoC bootrom. */
export const ROCKCHIP_USB_VID = 0x2207;

/**
 * Product ids observed on the wire when a Rockchip SoC enumerates in
 * maskrom mode. The list is intentionally permissive — the trailing
 * digits of the pid track the SoC family but new revisions ship every
 * year; the rockusb protocol itself is stable across them. Treat any
 * 0x2207 device as a candidate and let the loader-stage handshake
 * confirm we can talk to it.
 *
 * Confirmed entries: RV1106 (0x110c). The other product ids below are
 * documented in public schematics and Rockchip community knowledge for
 * the listed SoC family but should be considered best-effort labels.
 */
export const ROCKCHIP_MASKROM_PIDS: Record<number, string> = {
  0x110c: "RV1106 maskrom",
  0x110b: "RV1103 maskrom",
  0x320a: "RK3308 maskrom",
  0x350a: "RK3568 maskrom",
  0x350b: "RK3566 maskrom",
  0x350c: "RK3588 maskrom",
  0x320c: "RK3399 maskrom",
};

/**
 * Product ids observed once the SoC has been uplifted into the loader
 * stage (i.e. after the DDR init / loader blob has been pushed). For
 * most SoCs the loader stage reuses the same pid as the maskrom — the
 * device interface descriptor changes from a tiny control-only set to
 * one with bulk endpoints. We keep a separate constant so future
 * loader-stage-specific quirks have a place to land.
 */
export const ROCKCHIP_LOADER_PIDS: Record<number, string> = {
  0x110c: "RV1106 loader",
  0x110b: "RV1103 loader",
};

/** USB device filter set for the Rockchip bootrom. */
export const ROCKCHIP_DEVICE_FILTERS: USBDeviceFilter[] = [
  { vendorId: ROCKCHIP_USB_VID },
];

// ── rockusb protocol constants ───────────────────────────────

/** USB Mass Storage CBW signature ("USBC", little-endian). */
const CBW_SIGNATURE = 0x43425355;
/** USB Mass Storage CSW signature ("USBS", little-endian). */
export const CSW_SIGNATURE = 0x53425355;

/** Length of the command block wrapper sent on bulk-OUT before each op. */
const CBW_LENGTH = 31;
/** Length of the command status wrapper returned on bulk-IN after each op. */
export const CSW_LENGTH = 13;

/** rockusb opcode values used in the CBW command block. */
export const ROCKUSB_OP = {
  READ_FLASH_ID: 0x01,
  TEST_UNIT_READY: 0x00,
  READ_LBA: 0x14,
  WRITE_LBA: 0x15,
  ERASE_LBA: 0x25,
  READ_CAPABILITY: 0xaa,
  RESET_DEVICE: 0xff,
} as const;

/** Direction bit in CBW.bmCBWFlags. */
const CBW_FLAG_IN = 0x80;
const CBW_FLAG_OUT = 0x00;

/** Default LBA size. eMMC and the rockusb protocol both use 512-byte
 *  sectors; we don't expose this as configurable today. */
export const LBA_SIZE = 512;

// ── CBW framing ──────────────────────────────────────────────

/** CBW direction for a rockusb command. */
export type RockusbDirection = "in" | "out" | "none";

/** One rockusb command: CBW fields plus an optional OUT data stage. */
export interface RockusbCommand {
  opcode: number;
  direction: RockusbDirection;
  transferLength: number;
  cb?: Uint8Array;
  data?: Uint8Array;
}

/**
 * Build a 31-byte command block wrapper. The opcode is CBWCB[0] (byte 15)
 * and `cb` fills CBWCB[1..15] (bytes 16..30).
 */
export function buildRockusbCbw(args: {
  tag: number;
  transferLength: number;
  direction: RockusbDirection;
  opcode: number;
  cb?: Uint8Array;
}): Uint8Array {
  if ((args.tag >>> 0) !== args.tag) {
    throw new Error("CBW tag exceeds u32 range.");
  }
  if (args.transferLength < 0 || args.transferLength > 0xffffffff) {
    throw new Error("CBW transferLength exceeds u32 range.");
  }
  if (args.opcode < 0 || args.opcode > 0xff) {
    throw new Error("CBW opcode out of range (must fit in one byte).");
  }
  const cbw = new Uint8Array(CBW_LENGTH);
  const view = new DataView(cbw.buffer);
  view.setUint32(0, CBW_SIGNATURE, true);
  view.setUint32(4, args.tag, true);
  view.setUint32(8, args.transferLength, true);
  // Per USB Mass Storage BOT spec, the direction flag is set to OUT
  // (0x00) when there is no data stage; only IN commands set bit 7.
  cbw[12] = args.direction === "in" ? CBW_FLAG_IN : CBW_FLAG_OUT;
  cbw[13] = 0; // bCBWLUN
  // bCBWCBLength: opcode + 15-byte command block.
  cbw[14] = 16;
  cbw[15] = args.opcode;
  if (args.cb && args.cb.byteLength > 0) {
    cbw.set(args.cb.subarray(0, Math.min(args.cb.byteLength, 15)), 16);
  }
  return cbw;
}

/**
 * READ_LBA / WRITE_LBA command block (CBWCB[1..15]) in rkdeveloptool's
 * packed layout {opcode, reserved, address(BE u32), reserved, length(BE u16), ...}:
 * the address lands at CBWCB[2..5] and the sector count at CBWCB[7..8].
 */
export function lbaCommandBlock(startLba: number, lbaCount: number): Uint8Array {
  const cb = new Uint8Array(15);
  const view = new DataView(cb.buffer);
  view.setUint32(1, startLba >>> 0, false);
  view.setUint16(6, lbaCount & 0xffff, false);
  return cb;
}

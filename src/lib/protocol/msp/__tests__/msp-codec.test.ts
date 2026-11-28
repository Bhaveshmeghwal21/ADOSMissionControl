// @vitest-environment node
/**
 * MSP codec, parser, and queue unit tests. Runs in the node environment: the
 * suite exercises low-level binary codec behaviour (CRC byte tables, frame
 * round-trips, parser state machines) and needs no DOM.
 *
 * @module protocol/msp/__tests__/msp-codec.test
 */

import { describe, expect, it } from 'vitest';
import {
  crc8DvbS2,
  crc8DvbS2Update,
  xorChecksum,
  encodeMspV1,
  encodeMspV2,
  encodeMsp,
  encodeResponseV1,
  encodeResponseV2,
} from '../msp-codec';
import { MspParser } from '../msp-parser';
import type { ParsedMspFrame } from '../msp-parser';
import { MspSerialQueue } from '../msp-serial-queue';
import { MSP } from '../msp-constants';

// ── CRC Tests ──────────────────────────────────────────────

describe('crc8DvbS2', () => {
  it('returns 0 for empty buffer', () => {
    expect(crc8DvbS2(new Uint8Array(0))).toBe(0);
  });

  it('computes known values for single bytes', () => {
    // CRC of [0x00]: 0 ^ 0x00 = 0, 8 shifts of 0 = 0
    expect(crc8DvbS2(new Uint8Array([0x00]))).toBe(0);
    // CRC of [0x80]: 0 ^ 0x80 = 0x80, first shift: (0x80 << 1) ^ 0xD5 = 0xD5 & 0xFF...
    const crcOf80 = crc8DvbS2(new Uint8Array([0x80]));
    expect(typeof crcOf80).toBe('number');
    expect(crcOf80 >= 0 && crcOf80 <= 255).toBe(true);
  });

  it('processes subrange correctly', () => {
    const buf = new Uint8Array([0xff, 0x01, 0x02, 0x03, 0xff]);
    const full = crc8DvbS2(new Uint8Array([0x01, 0x02, 0x03]));
    const sub = crc8DvbS2(buf, 1, 4);
    expect(sub).toBe(full);
  });

  it('crc8DvbS2Update matches byte-by-byte processing', () => {
    const data = new Uint8Array([0x10, 0x20, 0x30, 0x40]);
    const batchCrc = crc8DvbS2(data);
    let incrementalCrc = 0;
    for (const byte of data) {
      incrementalCrc = crc8DvbS2Update(incrementalCrc, byte);
    }
    expect(incrementalCrc).toBe(batchCrc);
  });
});

describe('xorChecksum', () => {
  it('computes XOR for empty payload', () => {
    // size=0, cmd=108 => 0 ^ 108 = 108
    expect(xorChecksum(0, 108, new Uint8Array(0))).toBe(108);
  });

  it('computes XOR for non-empty payload', () => {
    const payload = new Uint8Array([0x01, 0x02, 0x03]);
    // size=3, cmd=112 => 3 ^ 112 = 115, then ^ 1 = 114, ^ 2 = 112, ^ 3 = 115
    const expected = 3 ^ 112 ^ 0x01 ^ 0x02 ^ 0x03;
    expect(xorChecksum(3, 112, payload)).toBe(expected);
  });
});

// ── Encoder Tests ──────────────────────────────────────────

describe('encodeMspV1', () => {
  it('encodes request with no payload', () => {
    // MSP_ATTITUDE = 108, no payload
    const frame = encodeMspV1(MSP.MSP_ATTITUDE);
    expect(frame[0]).toBe(0x24); // $
    expect(frame[1]).toBe(0x4d); // M
    expect(frame[2]).toBe(0x3c); // <
    expect(frame[3]).toBe(0);    // length
    expect(frame[4]).toBe(108);  // command
    expect(frame[5]).toBe(xorChecksum(0, 108, new Uint8Array(0))); // checksum
    expect(frame.length).toBe(6);
  });

  it('encodes request with payload', () => {
    const payload = new Uint8Array([0x0a, 0x0b]);
    const frame = encodeMspV1(MSP.MSP_PID, payload);
    expect(frame[0]).toBe(0x24);
    expect(frame[1]).toBe(0x4d);
    expect(frame[2]).toBe(0x3c);
    expect(frame[3]).toBe(2);    // length
    expect(frame[4]).toBe(112);  // MSP_PID
    expect(frame[5]).toBe(0x0a);
    expect(frame[6]).toBe(0x0b);
    expect(frame[7]).toBe(xorChecksum(2, 112, payload));
    expect(frame.length).toBe(8);
  });
});

describe('encodeMspV2', () => {
  it('encodes V2 request with no payload', () => {
    const frame = encodeMspV2(0x3006); // MSP2_GET_TEXT
    expect(frame[0]).toBe(0x24); // $
    expect(frame[1]).toBe(0x58); // X
    expect(frame[2]).toBe(0x3c); // <
    expect(frame[3]).toBe(0);    // flags
    expect(frame[4]).toBe(0x06); // cmd low
    expect(frame[5]).toBe(0x30); // cmd high
    expect(frame[6]).toBe(0);    // len low
    expect(frame[7]).toBe(0);    // len high
    // CRC covers [3..7]
    const expectedCrc = crc8DvbS2(frame, 3, 8);
    expect(frame[8]).toBe(expectedCrc);
    expect(frame.length).toBe(9);
  });

  it('encodes V2 request with payload', () => {
    const payload = new Uint8Array([0x01, 0x02, 0x03]);
    const frame = encodeMspV2(0x3006, payload);
    expect(frame.length).toBe(12); // 9 + 3
    expect(frame[6]).toBe(3);  // len low
    expect(frame[7]).toBe(0);  // len high
    expect(frame[8]).toBe(0x01);
    expect(frame[9]).toBe(0x02);
    expect(frame[10]).toBe(0x03);
    const expectedCrc = crc8DvbS2(frame, 3, 11);
    expect(frame[11]).toBe(expectedCrc);
  });
});

describe('encodeMsp (smart encoder)', () => {
  it('uses V1 for low command codes with small payload', () => {
    const frame = encodeMsp(108); // MSP_ATTITUDE
    expect(frame[1]).toBe(0x4d); // M = V1
  });

  it('uses V2 for command codes >= 255', () => {
    const frame = encodeMsp(0x3000); // MSP2 command
    expect(frame[1]).toBe(0x58); // X = V2
  });
});

// ── Round-trip Tests ───────────────────────────────────────

describe('MSPv1 encode/decode round-trip', () => {
  it('round-trips empty payload (command 108)', () => {
    const response = encodeResponseV1(108, new Uint8Array(0));
    const parser = new MspParser();
    const frames: ParsedMspFrame[] = [];
    parser.onFrame((f) => frames.push(f));
    parser.feed(response);
    expect(frames.length).toBe(1);
    expect(frames[0].version).toBe(1);
    expect(frames[0].command).toBe(108);
    expect(frames[0].payload.length).toBe(0);
    expect(frames[0].direction).toBe('response');
  });

  it('round-trips 30-byte payload (command 112)', () => {
    const payload = new Uint8Array(30);
    for (let i = 0; i < 30; i++) payload[i] = i * 3;
    const response = encodeResponseV1(112, payload);
    const parser = new MspParser();
    const frames: ParsedMspFrame[] = [];
    parser.onFrame((f) => frames.push(f));
    parser.feed(response);
    expect(frames.length).toBe(1);
    expect(frames[0].command).toBe(112);
    expect(Array.from(frames[0].payload)).toEqual(Array.from(payload));
  });
});

describe('MSPv2 encode/decode round-trip', () => {
  it('round-trips command 0x3006 with payload', () => {
    const payload = new Uint8Array([0x41, 0x42, 0x43, 0x44]); // "ABCD"
    const response = encodeResponseV2(0x3006, payload);
    const parser = new MspParser();
    const frames: ParsedMspFrame[] = [];
    parser.onFrame((f) => frames.push(f));
    parser.feed(response);
    expect(frames.length).toBe(1);
    expect(frames[0].version).toBe(2);
    expect(frames[0].command).toBe(0x3006);
    expect(Array.from(frames[0].payload)).toEqual([0x41, 0x42, 0x43, 0x44]);
    expect(frames[0].direction).toBe('response');
  });
});

// ── Error Frame Tests ──────────────────────────────────────

describe('Error frame parsing', () => {
  it('parses MSPv1 error frame ($M!)', () => {
    const errFrame = encodeResponseV1(108, new Uint8Array(0), true);
    // Verify the error direction byte
    expect(errFrame[2]).toBe(0x21); // '!'
    const parser = new MspParser();
    const frames: ParsedMspFrame[] = [];
    parser.onFrame((f) => frames.push(f));
    parser.feed(errFrame);
    expect(frames.length).toBe(1);
    expect(frames[0].direction).toBe('error');
    expect(frames[0].command).toBe(108);
  });

  it('parses MSPv2 error frame ($X!)', () => {
    const errFrame = encodeResponseV2(0x3004, new Uint8Array([0x01]), true);
    expect(errFrame[2]).toBe(0x21);
    const parser = new MspParser();
    const frames: ParsedMspFrame[] = [];
    parser.onFrame((f) => frames.push(f));
    parser.feed(errFrame);
    expect(frames.length).toBe(1);
    expect(frames[0].direction).toBe('error');
    expect(frames[0].command).toBe(0x3004);
  });
});

// ── Parser Interleaving Tests ──────────────────────────────

describe('Parser handles interleaved V1/V2 frames', () => {
  it('parses V1 then V2 frame in one stream', () => {
    const v1 = encodeResponseV1(108, new Uint8Array([0x01, 0x02]));
    const v2 = encodeResponseV2(0x3006, new Uint8Array([0x03]));
    const combined = new Uint8Array(v1.length + v2.length);
    combined.set(v1, 0);
    combined.set(v2, v1.length);

    const parser = new MspParser();
    const frames: ParsedMspFrame[] = [];
    parser.onFrame((f) => frames.push(f));
    parser.feed(combined);

    expect(frames.length).toBe(2);
    expect(frames[0].version).toBe(1);
    expect(frames[0].command).toBe(108);
    expect(frames[1].version).toBe(2);
    expect(frames[1].command).toBe(0x3006);
  });

  it('parses V2 then V1 frame in one stream', () => {
    const v2 = encodeResponseV2(0x3001, new Uint8Array([0x10, 0x20]));
    const v1 = encodeResponseV1(101, new Uint8Array([0x30]));
    const combined = new Uint8Array(v2.length + v1.length);
    combined.set(v2, 0);
    combined.set(v1, v2.length);

    const parser = new MspParser();
    const frames: ParsedMspFrame[] = [];
    parser.onFrame((f) => frames.push(f));
    parser.feed(combined);

    expect(frames.length).toBe(2);
    expect(frames[0].version).toBe(2);
    expect(frames[1].version).toBe(1);
  });
});

// ── Parser reset and CRC failure ───────────────────────────

describe('Parser edge cases', () => {
  it('silently drops frames with bad CRC', () => {
    const response = encodeResponseV1(108, new Uint8Array([0x01]));
    // Corrupt the checksum
    response[response.length - 1] ^= 0xff;
    const parser = new MspParser();
    const frames: ParsedMspFrame[] = [];
    parser.onFrame((f) => frames.push(f));
    parser.feed(response);
    expect(frames.length).toBe(0);
  });

  it('reset() clears state and allows fresh parsing', () => {
    const parser = new MspParser();
    const frames: ParsedMspFrame[] = [];
    parser.onFrame((f) => frames.push(f));

    // Feed partial frame then reset
    parser.feed(new Uint8Array([0x24, 0x4d, 0x3e]));
    parser.reset();

    // Feed complete frame after reset
    const response = encodeResponseV1(110, new Uint8Array([0x05]));
    parser.feed(response);
    expect(frames.length).toBe(1);
    expect(frames[0].command).toBe(110);
  });

  it('unsubscribe removes callback', () => {
    const parser = new MspParser();
    const frames: ParsedMspFrame[] = [];
    const unsub = parser.onFrame((f) => frames.push(f));

    parser.feed(encodeResponseV1(108, new Uint8Array(0)));
    expect(frames.length).toBe(1);

    unsub();
    parser.feed(encodeResponseV1(108, new Uint8Array(0)));
    expect(frames.length).toBe(1); // no new frame
  });
});

// ── Serial Queue Tests ─────────────────────────────────────

describe('MspSerialQueue', () => {
  it('sends request and resolves on matching response', async () => {
    const parser = new MspParser();
    const sent: Uint8Array[] = [];
    const queue = new MspSerialQueue(
      (data) => sent.push(data),
      parser,
      500,
      0,
    );

    const promise = queue.send(108);
    expect(sent.length).toBe(1);

    // Simulate response
    parser.feed(encodeResponseV1(108, new Uint8Array([0x10, 0x20])));
    const frame = await promise;
    expect(frame.command).toBe(108);
    expect(frame.payload[0]).toBe(0x10);

    queue.destroy();
  });

  it('queues multiple requests sequentially', async () => {
    const parser = new MspParser();
    const sent: Uint8Array[] = [];
    const queue = new MspSerialQueue(
      (data) => sent.push(data),
      parser,
      500,
      0,
    );

    const p1 = queue.send(108);
    const p2 = queue.send(110);

    // Only first should be sent immediately
    expect(sent.length).toBe(1);

    // Respond to first
    parser.feed(encodeResponseV1(108, new Uint8Array(0)));
    await p1;

    // Second should now be sent
    expect(sent.length).toBe(2);

    // Respond to second
    parser.feed(encodeResponseV1(110, new Uint8Array([0x05])));
    const f2 = await p2;
    expect(f2.command).toBe(110);

    queue.destroy();
  });

  it('rejects on timeout after max retries', async () => {
    const parser = new MspParser();
    const queue = new MspSerialQueue(
      () => {},
      parser,
      50, // 50ms timeout
      1,  // 1 retry (2 total attempts)
    );

    const promise = queue.send(108);
    // Don't send any response, let it timeout
    await expect(promise).rejects.toThrow(/MSP timeout/);

    queue.destroy();
  });

  it('flush rejects all pending', async () => {
    const parser = new MspParser();
    const queue = new MspSerialQueue(
      () => {},
      parser,
      5000,
      0,
    );

    const p1 = queue.send(108);
    const p2 = queue.send(110);

    queue.flush();

    await expect(p1).rejects.toThrow(/Disconnected/);
    await expect(p2).rejects.toThrow(/Disconnected/);

    queue.destroy();
  });

  it('sendNoReply sends immediately without queuing', () => {
    const parser = new MspParser();
    const sent: Uint8Array[] = [];
    const queue = new MspSerialQueue(
      (data) => sent.push(data),
      parser,
      500,
      0,
    );

    // Queue a normal request first (catch rejection from destroy)
    const pending = queue.send(108).catch(() => {});
    expect(sent.length).toBe(1);

    // sendNoReply should send immediately
    queue.sendNoReply(200, new Uint8Array([0x01, 0x02]));
    expect(sent.length).toBe(2);

    // Second send should be MSP_SET_RAW_RC
    expect(sent[1][4]).toBe(200);

    queue.destroy();
    void pending;
  });

  it('pending count is accurate', () => {
    const parser = new MspParser();
    const queue = new MspSerialQueue(
      () => {},
      parser,
      5000,
      0,
    );

    expect(queue.pending).toBe(0);

    // Catch rejections from flush/destroy
    const p1 = queue.send(108).catch(() => {});
    expect(queue.pending).toBe(1); // active

    const p2 = queue.send(110).catch(() => {});
    expect(queue.pending).toBe(2); // active + 1 queued

    queue.flush();
    expect(queue.pending).toBe(0);

    queue.destroy();
    void p1;
    void p2;
  });
});

/**
 * @license GPL-3.0-only
 *
 * The MSP adapter's facets follow the board it identified at connect: every
 * MSP link carries the MSP facet, and only an iNav flight controller carries
 * the iNav facet. A Betaflight board offering `facets.inav` would put iNav
 * panels (EZ Tune, geozones, safehomes) in front of a board that answers none
 * of their commands.
 */

import { afterEach, describe, expect, it } from 'vitest'

import { MSPAdapter } from '../msp-adapter'
import { MSP } from '../msp/msp-constants'
import { encodeResponseV1, encodeResponseV2 } from '../msp/msp-codec'
import type { Transport, TransportEventMap } from '../types'

const ascii = (s: string) => new TextEncoder().encode(s)

/** The identity replies the connect handshake reads; anything else answers empty. */
function identityReplies(variant: 'INAV' | 'BTFL'): Map<number, Uint8Array> {
  return new Map([
    [MSP.MSP_API_VERSION, new Uint8Array([0, 2, 5])],
    [MSP.MSP_FC_VARIANT, ascii(variant)],
    [MSP.MSP_FC_VERSION, new Uint8Array([7, 1, 2])],
    // Board id, hardware revision (u16), board type.
    [MSP.MSP_BOARD_INFO, new Uint8Array([...ascii('MTKS'), 0, 0, 0])],
    [MSP.MSP_BOXNAMES, ascii('ARM;')],
    [MSP.MSP_BOXIDS, new Uint8Array([0])],
  ])
}

/** A flight controller on the other end of a byte transport, answering MSP v1 and v2 requests. */
class FakeMspBoard implements Transport {
  readonly type = 'webserial' as const
  readonly canCommand = true
  isConnected = true
  private handlers: { [K in keyof TransportEventMap]: Array<(data: TransportEventMap[K]) => void> } = {
    data: [], close: [], error: [],
  }

  constructor(private readonly replies: Map<number, Uint8Array>) {}

  async connect(): Promise<void> {}
  async disconnect(): Promise<void> { this.isConnected = false }

  on<K extends keyof TransportEventMap>(event: K, handler: (data: TransportEventMap[K]) => void): void {
    this.handlers[event].push(handler)
  }

  off<K extends keyof TransportEventMap>(event: K, handler: (data: TransportEventMap[K]) => void): void {
    const list = this.handlers[event] as Array<(data: TransportEventMap[K]) => void>
    const i = list.indexOf(handler)
    if (i >= 0) list.splice(i, 1)
  }

  send(frame: Uint8Array): void {
    // `$M<` size cmd … (v1) or `$X<` flag cmdLo cmdHi … (v2).
    if (frame[0] !== 0x24 || frame[2] !== 0x3c) return
    const v2 = frame[1] === 0x58
    const command = v2 ? frame[4] | (frame[5] << 8) : frame[4]
    const payload = this.replies.get(command) ?? new Uint8Array()
    const reply = v2 ? encodeResponseV2(command, payload) : encodeResponseV1(command, payload)
    queueMicrotask(() => {
      for (const handler of this.handlers.data) handler(reply)
    })
  }
}

describe('MSP adapter facets', () => {
  let adapter: MSPAdapter | null = null

  afterEach(async () => {
    await adapter?.disconnect()
    adapter = null
  })

  it('carries the MSP and iNav facets on an iNav board', async () => {
    adapter = new MSPAdapter()
    const info = await adapter.connect(new FakeMspBoard(identityReplies('INAV')))
    expect(info.firmwareType).toBe('inav')
    expect(adapter.facets.msp).toBe(adapter)
    expect(adapter.facets.inav).toBe(adapter)
  })

  it('carries the MSP facet and no iNav facet on a Betaflight board', async () => {
    adapter = new MSPAdapter()
    const info = await adapter.connect(new FakeMspBoard(identityReplies('BTFL')))
    expect(info.firmwareType).toBe('betaflight')
    expect(adapter.facets.msp).toBe(adapter)
    expect(adapter.facets.inav).toBeUndefined()
  })
})

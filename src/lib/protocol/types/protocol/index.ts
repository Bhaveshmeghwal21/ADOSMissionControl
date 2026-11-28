/**
 * Main DroneProtocol interface : the top-level API surface for the GCS.
 *
 * @module protocol/types/protocol
 */

// Re-export the settings value/metadata shapes so consumers can import them
// from the protocol contract barrel rather than reaching into the MSP layer.
export type { SettingInfo, SettingValue } from '../../msp/settings';
export { settingNumber } from '../../msp/settings';
export type { MspSerialPort } from '../../msp/decoders/config/serial';
export type { MspOsdConfig, MspOsdGeneralConfig } from '../../msp/decoders/config/osd';
export type { BfRxConfig } from '../../msp/decoders/config/rx';
export type { HsvColor, BfLedModeColor } from '../betaflight';
export type { MspModeBox, MspModeRange, MspAdjustmentRange } from '../../msp/msp-decoders-status';

import type { DroneProtocolBase } from './base';
import type { DroneProtocolSubscriptions } from './subscriptions';
import type { DroneProtocolVehicleIo } from './vehicle-io';
import type { ProtocolFacets } from './facets';

export type { LinkInfo, GuidedGotoOptions, CommandQueueSnapshot } from './base';
export type { ArmingFlagsCallback, NavStatusCallback } from './subscriptions';
export type { ProtocolFacets, MspFacet, InavFacet, FtpFacet, CameraFacet, FtpDirEntry } from './facets';

/** The members every link carries: connection, commands, stored state, telemetry. */
export interface DroneProtocolCore
  extends DroneProtocolBase,
    DroneProtocolVehicleIo,
    DroneProtocolSubscriptions {}

/**
 * Top-level protocol interface that the GCS talks to.
 *
 * Implementations (MAVLink, MSP) fulfil the core contract and expose the
 * firmware-specific operations they carry as facets. The Zustand
 * `DroneManager` store holds a `DroneProtocol` per connected vehicle and
 * bridges telemetry callbacks into reactive store state.
 */
export interface DroneProtocol extends DroneProtocolCore {
  /** Firmware-specific operation groups; an absent facet is not carried by this link. */
  readonly facets: ProtocolFacets;
}

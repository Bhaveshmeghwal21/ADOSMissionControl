/**
 * iNav-specific MSP adapter functions.
 *
 * Mission upload/download, safehomes, geozones, battery config, mixer,
 * servo config, OSD, tuning (MC braking, rate dynamics, EZ tune), FW
 * approach, programming (logic conditions, programming PIDs, global vars),
 * and temp-sensor config readout.
 *
 * All multi-byte MSP2 codes (>254) route through the V2 encoder
 * automatically via the `MspSerialQueue`.
 *
 * This module is a facade over the msp-adapter/inav/ folder. Each feature
 * lives in its own file; this barrel just re-exports them.
 *
 * @module protocol/msp-adapter-inav
 */

export {
  inavDownloadMission,
  inavUploadMission,
  inavDownloadSafehomes,
  inavUploadSafehomes,
  inavDownloadGeozones,
  inavUploadGeozones,
} from './mission'

export {
  inavGetBatteryConfig,
  inavSetBatteryConfig,
  inavSelectBatteryProfile,
  inavGetActiveProfiles,
  inavSelectControlProfile,
} from './battery'

export {
  inavGetMixerConfig,
  inavSelectMixerProfile,
  inavGetOutputMapping,
  inavGetTimerOutputModes,
  inavSetTimerOutputMode,
  inavGetServoConfigs,
  inavSetServoConfig,
  inavDownloadMotorMixer,
  inavUploadMotorMixer,
  inavDownloadServoMixer,
  inavUploadServoMixer,
} from './mixer'

export { inavGetTempSensorConfigs, inavGetTemperatures, inavGetCalibrationData } from './sensors'

export {
  inavGetMcBraking,
  inavSetMcBraking,
  inavGetRateDynamics,
  inavSetRateDynamics,
  inavGetEzTune,
  inavSetEzTune,
} from './tuning'

export {
  inavGetFwApproach,
  inavSetFwApproach,
} from './fw-approach'

export {
  inavGetOsdLayoutsHeader,
  inavGetOsdAlarms,
  inavSetOsdAlarms,
  inavGetOsdPreferences,
  inavSetOsdPreferences,
  inavGetCustomOsdElements,
  inavSetCustomOsdElement,
} from './osd'

export {
  inavDownloadLogicConditions,
  inavUploadLogicCondition,
  inavDownloadLogicConditionsStatus,
  inavDownloadGvarStatus,
  inavSetGvar,
  inavDownloadProgrammingPids,
  inavUploadProgrammingPid,
  inavDownloadProgrammingPidStatus,
} from './programming'

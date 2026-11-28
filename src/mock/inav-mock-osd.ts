/**
 * The demo iNav FC's OSD: alarms, preferences, custom elements, the layout
 * the editor reads and writes, and font upload. The config block derives its
 * video system, units, alarms and capacity warning from the state the other
 * OSD panels and the active battery profile write, so they cannot disagree.
 *
 * @license GPL-3.0-only
 */

import type { CommandResult, MspOsdConfig, MspOsdGeneralConfig } from "@/lib/protocol/types";
import type {
  INavOsdAlarms, INavOsdPreferences, INavOsdLayoutsHeader, INavCustomOsdElement, INavCustomOsdElementsInfo,
} from "@/lib/protocol/types/inav";
import { INavMockSettings } from "./inav-mock-settings";
import { ok, seedOsdItems, OSD_ITEM_COUNT } from "./inav-mock-seeds";

/** MSP_OSD_CONFIG flags bit 0: the OSD feature is enabled. */
const OSD_FLAG_FEATURE_ENABLED = 0x01;

export abstract class INavMockOsd extends INavMockSettings {
  private osdAlarms: INavOsdAlarms = {
    rssi: 30, flyMinutes: 10, maxAltitude: 100, distance: 1000, maxNegAltitude: 5,
    gforce: 500, gforceAxisMin: -100, gforceAxisMax: 500, current: 30,
    imuTempMin: -200, imuTempMax: 600, baroTempMin: -200, baroTempMax: 600,
    adsbDistanceWarning: 2000, adsbDistanceAlert: 1000,
  };
  private osdPreferences: INavOsdPreferences = {
    videoSystem: 0, mainVoltageDecimals: 1, ahiReverseRoll: 0, crosshairsStyle: 0,
    leftSidebarScroll: 0, rightSidebarScroll: 0, sidebarScrollArrows: 0,
    units: 1, statsEnergyUnit: 0, adsbWarningStyle: 0,
  };
  private osdWarnings = 0;
  private customOsdElements: INavCustomOsdElement[] = Array.from({ length: 8 }, (_, i) => ({
    index: i,
    parts: [],
    visibility: { type: 1, value: 0 },
    text: "",
  }));
  private osdItems: Array<{ position: number }> = seedOsdItems();

  async getOsdLayoutsHeader(): Promise<INavOsdLayoutsHeader> { return { layoutCount: 4, itemCount: OSD_ITEM_COUNT, variant: 0 }; }
  async getOsdAlarms(): Promise<INavOsdAlarms> { return { ...this.osdAlarms }; }
  async setOsdAlarms(a: INavOsdAlarms): Promise<CommandResult> { this.osdAlarms = { ...a }; return ok("OSD alarms saved"); }
  async getOsdPreferences(): Promise<INavOsdPreferences> { return { ...this.osdPreferences }; }
  async setOsdPreferences(p: INavOsdPreferences): Promise<CommandResult> { this.osdPreferences = { ...p }; return ok("OSD preferences saved"); }

  async getCustomOsdElements(): Promise<{ info: INavCustomOsdElementsInfo; elements: INavCustomOsdElement[] }> {
    return {
      info: { maxElements: this.customOsdElements.length, textLength: 16, partCount: 0 },
      elements: this.customOsdElements.map((el) => ({
        index: el.index,
        parts: el.parts.map((p) => ({ ...p })),
        visibility: { ...el.visibility },
        text: el.text,
      })),
    };
  }

  async setCustomOsdElement(el: INavCustomOsdElement): Promise<CommandResult> {
    if (el.index >= 0 && el.index < this.customOsdElements.length) {
      this.customOsdElements[el.index] = {
        index: el.index,
        parts: el.parts.map((p) => ({ ...p })),
        visibility: { ...el.visibility },
        text: el.text,
      };
    }
    return ok(`Custom OSD element ${el.index} saved`);
  }

  async getOsdConfig(): Promise<MspOsdConfig> {
    return {
      flags: OSD_FLAG_FEATURE_ENABLED,
      videoSystem: this.osdPreferences.videoSystem,
      units: this.osdPreferences.units,
      rssiAlarm: this.osdAlarms.rssi,
      capacityWarning: this.batteryProfiles[this.activeBatteryProfile].capacityWarningMah,
      altAlarm: this.osdAlarms.maxAltitude,
      enabledWarnings: this.osdWarnings,
      itemCount: this.osdItems.length,
      osdProfileCount: 1,
      osdProfileIndex: 1,
      items: this.osdItems.map((i) => ({ ...i })),
    };
  }

  async writeOsdLayout(items: Array<{ index: number; position: number }>, general?: MspOsdGeneralConfig): Promise<CommandResult> {
    if (general !== undefined) {
      this.osdPreferences.videoSystem = general.videoSystem;
      this.osdPreferences.units = general.units;
      this.osdAlarms.rssi = general.rssiAlarm;
      this.osdAlarms.maxAltitude = general.altAlarm;
      this.osdWarnings = general.enabledWarnings;
      this.batteryProfiles[this.activeBatteryProfile] = {
        ...this.batteryProfiles[this.activeBatteryProfile],
        capacityWarningMah: general.capacityWarning,
      };
    }
    for (const item of items) {
      if (item.index >= 0 && item.index < this.osdItems.length) {
        this.osdItems[item.index] = { position: item.position };
      }
    }
    return ok(`${items.length} OSD elements saved`);
  }

  /**
   * One MSP_OSD_CHAR_WRITE per glyph on hardware, so the progress callback
   * fires per glyph here too and the upload takes real wall time.
   */
  async uploadOsdFont(glyphs: Uint8Array[], onProgress?: (done: number, total: number) => void): Promise<CommandResult> {
    for (let i = 0; i < glyphs.length; i++) {
      await new Promise<void>((r) => setTimeout(r, 2));
      onProgress?.(i + 1, glyphs.length);
    }
    return ok(`Wrote ${glyphs.length} glyphs`);
  }
}

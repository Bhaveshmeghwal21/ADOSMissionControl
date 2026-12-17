/**
 * @license GPL-3.0-only
 *
 * Golden vectors: the RC transmitter's sticks, switches and setup validation
 * behave exactly as every other port's (`cockpit-spec/rc-golden.json`).
 */

import { describe, expect, it } from "vitest";

import golden from "@/lib/cockpit-spec/rc-golden.json";
import spec from "@/lib/cockpit-spec/rc-transmitter.json";
import {
  RC_CHANNELS,
  RcSwitches,
  rcAxes,
  validateRcSettings,
  type RcConditioning,
  type RcSettings,
  type RcSpec,
} from "../rc-transmitter";

const SPEC = spec as unknown as RcSpec;
const COND: RcConditioning = golden.conditioning;

interface Step {
  t_ms: number;
  channels: Record<string, number>;
  thr: number;
  expect: { name: string; held_ms: number }[];
  arm_block: string | null;
}

describe("RC transmitter · shared golden vectors", () => {
  it.each(golden.axes_cases.map((c) => [c.name, c] as const))("axes: %s", (_n, c) => {
    const ch = new Array<number>(RC_CHANNELS).fill(-1);
    c.channels.forEach((v, i) => (ch[i] = v));
    const got = rcAxes(ch, c.settings as RcSettings, COND);
    c.out.forEach((w, i) => expect(Math.abs(got[i] - w)).toBeLessThanOrEqual(golden.tolerance));
  });

  it.each(golden.switch_cases.map((c) => [c.name, c] as const))("switches: %s", (_n, c) => {
    const sw = new RcSwitches();
    const ch = new Array<number>(RC_CHANNELS).fill(-1);
    for (const step of c.steps as Step[]) {
      for (const [n, v] of Object.entries(step.channels)) ch[Number(n) - 1] = v;
      const t = sw.tick(ch, step.thr, c.settings as RcSettings, COND, golden.kill_hold_ms, step.t_ms);
      expect(t.actions).toEqual(step.expect);
      expect(t.arm_block).toBe(step.arm_block);
    }
  });

  it.each(golden.settings_cases.map((c, i) => [i, c] as const))("settings case %i", (_i, c) => {
    const r = validateRcSettings(c.settings, SPEC);
    expect(r.ok ? null : r.error).toBe(c.error);
  });
});

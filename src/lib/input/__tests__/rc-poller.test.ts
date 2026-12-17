/**
 * @license GPL-3.0-only
 *
 * An EdgeTX/OpenTX radio in USB Joystick mode reports no standard mapping,
 * yet it is usable: the poller reads its channels, publishes them, and the
 * pilot route streams the sticks `rcAxes` gives with no buttons.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type * as PilotStream from "../pilot-stream";

const spies = vi.hoisted(() => ({ input: vi.fn() }));
vi.mock("../pilot-stream", async (importOriginal) => ({
  ...(await importOriginal<typeof PilotStream>()),
  sticksRouteToPilot: () => true,
  sendPilotRelease: () => undefined,
  sendPilotInput: (axes: number[], buttons: number) => spies.input(axes, buttons),
}));

import { acquireGamepadPolling, manualControlTick } from "../gamepad-poller";
import { usePadStatusStore } from "../pad-status";
import { RC_COND } from "../rc-pad";
import { rcAxes } from "../rc-transmitter";
import { useInputStore } from "@/stores/input-store";

describe("RC transmitter in the gamepad poller", () => {
  let frame: (() => void) | null = null;
  let release: (() => void) | null = null;
  const axes = [0.3, 0.2, -0.4, 0.6, 0, 0, 0, 0];

  const radio = () =>
    ({
      id: "EdgeTX Joystick (Vendor: 1209 Product: 4f54)",
      mapping: "",
      connected: true,
      axes,
      timestamp: 1,
      buttons: Array.from({ length: 24 }, (_, i) => ({ pressed: i === 0, touched: false, value: i === 0 ? 1 : 0 })),
    }) as unknown as Gamepad;

  beforeEach(() => {
    spies.input.mockClear();
    vi.stubGlobal("requestAnimationFrame", (cb: () => void) => {
      frame = cb;
      return 1;
    });
    vi.stubGlobal("cancelAnimationFrame", () => {});
    vi.stubGlobal("navigator", { getGamepads: () => [radio()] });
    useInputStore.setState({ rc: { ...useInputStore.getState().rc, channel_order: "TAER" } });
  });

  afterEach(() => {
    release?.();
    release = null;
    vi.unstubAllGlobals();
    useInputStore.getState().resetInput();
  });

  it("is usable, publishes its channels and streams rcAxes", () => {
    release = acquireGamepadPolling();
    const next = frame;
    frame = null;
    next?.();

    expect(usePadStatusStore.getState()).toMatchObject({ usable: true, needsCalibration: false, rc: true });
    const s = useInputStore.getState();
    expect(s.rcChannels?.slice(0, 9)).toEqual([...axes, 1]);
    expect(s.rcChannels?.[9]).toBe(-1);
    const want = rcAxes(s.rcChannels!, s.rc, RC_COND);
    expect(s.axes).toEqual(want);

    manualControlTick();
    expect(spies.input).toHaveBeenCalledWith(want, 0);
  });
});

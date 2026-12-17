/**
 * @license GPL-3.0-only
 *
 * The radio's arm switch flipped on with the throttle centred arms through
 * the `arm` builtin, as a confirmed hold.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import type * as Skills from "@/lib/skills";

const spies = vi.hoisted(() => ({ activate: vi.fn(async () => undefined) }));
vi.mock("@/lib/skills", async (importOriginal) => ({
  ...(await importOriginal<typeof Skills>()),
  activate: (...args: unknown[]) => spies.activate(...(args as [])),
}));

import { useRcDispatcher } from "@/hooks/use-rc-dispatcher";
import { usePadStatusStore } from "@/lib/input/pad-status";
import { useInputStore } from "@/stores/input-store";

function Dispatcher() {
  useRcDispatcher("rc-drone");
  return null;
}

const channels = (ch5: number) => {
  const ch = new Array<number>(32).fill(-1);
  ch.fill(0, 0, 8);
  ch[4] = ch5;
  return ch;
};

beforeEach(() => {
  spies.activate.mockClear();
  useInputStore.setState({ rcChannels: null, axes: [0, 0, 0, 0] });
});

afterEach(() => {
  cleanup();
  useInputStore.getState().resetInput();
});

describe("RC switch dispatcher", () => {
  it("arms once when CH5 goes off to on with the throttle centred", () => {
    render(<Dispatcher />);
    act(() => useInputStore.setState({ rcChannels: channels(-1) }));
    act(() => useInputStore.setState({ rcChannels: channels(1) }));
    const calls = spies.activate.mock.calls as unknown[][];
    expect(calls).toHaveLength(1);
    expect(calls[0][0]).toBe("arm");
    expect(calls[0][2]).toEqual({ confirmedByHold: true, heldMs: 0 });
    expect(usePadStatusStore.getState().rcArmBlock).toBeNull();
  });

  it("blocks arming when the arm switch was on at connect", () => {
    render(<Dispatcher />);
    act(() => useInputStore.setState({ rcChannels: channels(1) }));
    expect(spies.activate).not.toHaveBeenCalled();
    expect(usePadStatusStore.getState().rcArmBlock).toBe("arm_switch_on_at_connect");
  });

  it("does not arm from a switch flipped while the tab was hidden", () => {
    vi.useFakeTimers();
    const hidden = vi.spyOn(document, "hidden", "get");
    try {
      render(<Dispatcher />);
      act(() => useInputStore.setState({ rcChannels: channels(-1) }));
      hidden.mockReturnValue(true);
      act(() => {
        document.dispatchEvent(new Event("visibilitychange"));
        vi.advanceTimersByTime(200);
      });
      hidden.mockReturnValue(false);
      act(() => {
        document.dispatchEvent(new Event("visibilitychange"));
        vi.advanceTimersByTime(200);
      });
      act(() => useInputStore.setState({ rcChannels: channels(1) }));
      expect(spies.activate).not.toHaveBeenCalled();
      expect(usePadStatusStore.getState().rcArmBlock).toBe("arm_switch_on_at_connect");
    } finally {
      hidden.mockRestore();
      vi.useRealTimers();
    }
  });
});

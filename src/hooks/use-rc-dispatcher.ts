/**
 * @module hooks/use-rc-dispatcher
 * @description An RC transmitter's switches as pilot actions: arm, disarm,
 * kill (held), return home and pause, through the same builtins the DS4
 * bindings fire, so a direct MAVLink link behaves as it does with a pad.
 *
 * @license GPL-3.0-only
 */

import { useEffect } from "react";

import { RC_COND, RC_KILL_HOLD_MS } from "@/lib/input/rc-pad";
import { RcSwitches } from "@/lib/input/rc-transmitter";
import { patchPadStatus } from "@/lib/input/pad-status";
import { activate, buildSkillContext } from "@/lib/skills";
import { useInputStore } from "@/stores/input-store";

/** The switch poll while a radio reports, so a held kill fires on time. */
const TICK_MS = 50;

export function useRcDispatcher(droneId: string): void {
  useEffect(() => {
    const switches = new RcSwitches();
    // A frame the poller published after mount or after the tab came back:
    // until then the channels are stale and must not become the baseline.
    let fresh = false;
    const step = () => {
      const { rcChannels, axes, rc } = useInputStore.getState();
      if (!rcChannels || !fresh || document.hidden) return;
      const t = switches.tick(rcChannels, axes[2], rc, RC_COND, RC_KILL_HOLD_MS, Date.now());
      patchPadStatus({ rcArmBlock: t.arm_block });
      for (const a of t.actions) {
        void activate(a.name, buildSkillContext(droneId), { confirmedByHold: true, heldMs: a.held_ms });
      }
    };
    const reset = () => {
      switches.reset();
      patchPadStatus({ rcArmBlock: null });
    };
    const unsub = useInputStore.subscribe((s, prev) => {
      if (s.rc !== prev.rc || (s.rcChannels === null && prev.rcChannels !== null)) reset();
      if (s.rcChannels !== prev.rcChannels) {
        fresh = true;
        step();
      }
    });
    const tick = setInterval(step, TICK_MS);
    const onVisibility = () => {
      if (!document.hidden) return;
      fresh = false;
      reset();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      unsub();
      clearInterval(tick);
      document.removeEventListener("visibilitychange", onVisibility);
      patchPadStatus({ rcArmBlock: null });
    };
  }, [droneId]);
}

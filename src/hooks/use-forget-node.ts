"use client";

/**
 * @module hooks/use-forget-node
 * @description The ONE hook every unpair / remove / forget control goes
 * through, so every surface clears the same set of sources (see
 * `forgetNode`). An unreachable node (`agentUnreachable`) is reported back
 * to the caller, which offers "forget on this GCS only" (see `useUnpairNode`).
 *
 * @license GPL-3.0-only
 */

import { useCallback } from "react";
import { forgetNode, type ForgetNodeResult } from "@/lib/agent/forget-node";

export interface UseForgetNodeOptions {
  /** Forget on this GCS only, without asking the node to release its pairing. */
  localOnly?: boolean;
}

/** Returns the forget action: callers hand over the node id and every
 * presence source is cleared. */
export function useForgetNode(): (
  nodeId: string,
  options?: UseForgetNodeOptions,
) => Promise<ForgetNodeResult> {
  return useCallback(
    (nodeId, options = {}) => forgetNode(nodeId, { localOnly: options.localOnly }),
    [],
  );
}

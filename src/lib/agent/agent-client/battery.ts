/**
 * @module agent/agent-client/battery
 * @description Reader for the agent's battery-health route: per-pack cell
 * health, time-to-reserve prediction and anomaly state.
 * @license GPL-3.0-only
 */

import { AGENT_ROUTES, type BatteryHealth } from "../agent-api.generated";
import { agentRequest, type RequestContext } from "./transport";

export function getBatteryHealth(ctx: RequestContext): Promise<BatteryHealth> {
  const route = AGENT_ROUTES.getV1Battery;
  return agentRequest(ctx, route.path, {
    schema: route.response,
    allowSchemaFallback: true,
  });
}

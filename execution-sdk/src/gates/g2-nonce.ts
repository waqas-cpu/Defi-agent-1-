import type { Layer4GateConfig } from "../config/layer4-config.js";
import type { GateResult, NonceStatusUpdate } from "../types/index.js";

export function runNonceGate(
  config: Layer4GateConfig["gate2"],
  updates: NonceStatusUpdate[],
  stuckNonces: number[]
): GateResult {
  const violations: string[] = [];

  const pending = updates.filter((u) => u.status === "pending" || u.status === "queued");
  if (pending.length > config.maxInFlight) {
    violations.push(`MAX_IN_FLIGHT: ${pending.length} > ${config.maxInFlight}`);
  }

  for (const n of stuckNonces) {
    violations.push(`STUCK_NONCE: ${n} pending > ${config.stuckTimeoutMs}ms`);
  }

  return {
    gateId: "EXEC-GATE-02",
    passed: violations.length === 0,
    severity: stuckNonces.length ? "HIGH" : "INFO",
    violations,
    metadata: { assigned: updates.length, stuck: stuckNonces.length },
    timestamp: Date.now(),
  };
}

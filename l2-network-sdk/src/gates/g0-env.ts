import type { L2NetworkGateConfig } from "../config/l2-network-config.js";
import { isProductionEnv } from "../config/resolve-config.js";
import { validateL2NetworkEnv } from "../validation/env-schema.js";
import type { GateResult } from "../types/index.js";

export function runEnvGate(config: L2NetworkGateConfig): GateResult {
  const { passed, violations } = validateL2NetworkEnv(
    config.gate0.strictEnv || isProductionEnv()
  );
  return {
    gateId: "L2-NET-GATE-00",
    passed,
    severity: passed ? "INFO" : "CRITICAL",
    violations,
    timestamp: Date.now(),
  };
}

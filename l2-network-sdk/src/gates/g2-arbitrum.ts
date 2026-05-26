import type { L2NetworkGateConfig } from "../config/l2-network-config.js";
import { validateArbitrumExecution } from "../modules/arbitrum-execution.js";
import { resolveChainKey } from "../registry/chain-registry.js";
import type { GateResult, L2NetworkRequest } from "../types/index.js";

/** Gate 2: Arbitrum One (l2-arb) */
export function runArbitrumGate(
  config: L2NetworkGateConfig,
  req: L2NetworkRequest,
  resolved: "zksync" | "arbitrum",
  relaxGates: boolean
): GateResult {
  if (resolved !== "arbitrum") {
    return {
      gateId: "L2-NET-GATE-02",
      passed: true,
      severity: "INFO",
      violations: [],
      metadata: { skipped: true, reason: "zksync_selected" },
      timestamp: Date.now(),
    };
  }

  const chainKey = resolveChainKey("arbitrum", req.chainId);
  const result = validateArbitrumExecution(config.gate2, chainKey, {
    protocol: req.protocol,
    intent: req.intent,
    slaFastLiquidity: req.slaFastLiquidity,
    bridgeType: req.bridge?.type,
    dryRun: relaxGates,
  });

  return {
    gateId: "L2-NET-GATE-02",
    passed: result.violations.length === 0,
    severity: "CRITICAL",
    violations: result.violations,
    metadata: {
      componentId: "l2-arb",
      fallbackTransportOk: result.fallbackTransportOk,
      fraudProofDays: config.gate2.fraudProofDays,
    },
    timestamp: Date.now(),
  };
}

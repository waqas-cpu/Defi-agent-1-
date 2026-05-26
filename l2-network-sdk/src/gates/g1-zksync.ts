import type { L2NetworkGateConfig } from "../config/l2-network-config.js";
import { validateZkSyncExecution } from "../modules/zksync-execution.js";
import { resolveChainKey } from "../registry/chain-registry.js";
import type { GateResult, L2NetworkRequest } from "../types/index.js";

/** Gate 1: zkSync Era (l2-zks) */
export function runZkSyncGate(
  config: L2NetworkGateConfig,
  req: L2NetworkRequest,
  resolved: "zksync" | "arbitrum",
  relaxGates: boolean
): GateResult {
  if (resolved !== "zksync") {
    return {
      gateId: "L2-NET-GATE-01",
      passed: true,
      severity: "INFO",
      violations: [],
      metadata: { skipped: true, reason: "arbitrum_selected" },
      timestamp: Date.now(),
    };
  }

  const chainKey = resolveChainKey("zksync", req.chainId);
  const result = validateZkSyncExecution(config.gate1, chainKey, {
    requiresGasAbstraction: req.requiresGasAbstraction,
    paymasterAddress: req.paymasterAddress,
    estimatedGasWei: req.estimatedGasWei,
    dryRun: relaxGates,
  });

  return {
    gateId: "L2-NET-GATE-01",
    passed: result.violations.length === 0,
    severity: "CRITICAL",
    violations: result.violations,
    metadata: {
      componentId: "l2-zks",
      estimatedFeeUsd: result.estimatedFeeUsd,
      softFinalityMs: result.softFinalityMs,
      paymasterValid: result.paymasterValid,
    },
    timestamp: Date.now(),
  };
}

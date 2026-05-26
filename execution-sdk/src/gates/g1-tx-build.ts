import type { Layer4GateConfig } from "../config/layer4-config.js";
import type { GateResult, TransactionApprovalRequest } from "../types/index.js";

export function runTxBuilderGate(
  config: Layer4GateConfig["gate1"],
  approvals: TransactionApprovalRequest[],
  gasBudgetWei?: bigint
): GateResult {
  const violations: string[] = [];

  for (const a of approvals) {
    if (!a.built.to.match(/^0x[a-fA-F0-9]{40}$/)) {
      violations.push(`SCHEMA_INVALID: step ${a.stepIndex} invalid to address`);
    }
    if (!a.built.data.startsWith("0x")) {
      violations.push(`SCHEMA_INVALID: step ${a.stepIndex} calldata must be hex`);
    }
    if (config.requireSimTrace && !a.simulatedSuccess) {
      violations.push(
        `SIM_REVERT: step ${a.stepIndex} preflight failed: ${a.revertReason ?? "unknown"}`
      );
    }
    if (a.built.gas > config.maxGasPerStep) {
      violations.push(`GAS_OVERFLOW: step ${a.stepIndex} gas ${a.built.gas} > max`);
    }
    if (a.riskFlags.includes("critical_slippage")) {
      violations.push(`RISK_FLAG: step ${a.stepIndex} critical slippage`);
    }
  }

  const totalGas = approvals.reduce((s, a) => s + a.simulatedGas, 0n);
  if (gasBudgetWei !== undefined && totalGas > gasBudgetWei) {
    violations.push(`GAS_BUDGET: total ${totalGas} > budget ${gasBudgetWei}`);
  }

  return {
    gateId: "EXEC-GATE-01",
    passed: violations.length === 0,
    severity: "CRITICAL",
    violations,
    metadata: { stepCount: approvals.length, totalGas: totalGas.toString() },
    timestamp: Date.now(),
  };
}

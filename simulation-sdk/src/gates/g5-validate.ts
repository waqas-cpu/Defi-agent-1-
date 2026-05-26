import type { Hex } from "viem";
import type { Layer2GateConfig } from "../config/layer2-config.js";
import type { GasEstimate, MevReport, TraceResult } from "../types/index.js";
import { hashJsonPayload } from "../crypto/hash.js";
import { Layer2GateError } from "../errors/gate-errors.js";

export interface G5ValidateInput {
  traces: TraceResult[];
  gas: GasEstimate;
  mev: MevReport;
}

export interface G5ValidateOutput {
  passed: boolean;
  gate5Hash: Hex;
  failures: string[];
}

export function gate5SimValidate(
  config: Layer2GateConfig["gate5"],
  input: G5ValidateInput
): G5ValidateOutput {
  const failures: string[] = [];

  if (config.requireAllStepsSuccess) {
    for (const t of input.traces) {
      if (!t.success) {
        failures.push(`Step ${t.stepIndex} reverted: ${t.revertReason ?? "unknown"}`);
      }
    }
  }

  if (!input.gas.withinBudget) {
    failures.push(`Gas ${input.gas.totalWei} exceeds budget`);
  }

  if (!input.mev.withinTolerance) {
    failures.push(`MEV exposure ${input.mev.attackerProfitEth} ETH exceeds tolerance`);
  }

  const passed = failures.length === 0;
  if (!passed && failures.some((f) => f.includes("reverted"))) {
    throw new Layer2GateError("G5", "G5-VALIDATE", failures.join("; "));
  }

  return {
    passed,
    gate5Hash: hashJsonPayload({ passed, failures }),
    failures,
  };
}

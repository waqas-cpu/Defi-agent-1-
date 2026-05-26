import type { Hex } from "viem";
import type { Layer2GateConfig } from "../config/layer2-config.js";
import type { MevReport, SimulationStep, TraceResult } from "../types/index.js";
import { hashJsonPayload } from "../crypto/hash.js";

export interface G4MevInput {
  steps: SimulationStep[];
  traces: TraceResult[];
  mevToleranceEth?: number;
}

export interface G4MevOutput {
  report: MevReport;
  gate4Hash: Hex;
}

export class MevScanner {
  constructor(private readonly config: Layer2GateConfig["gate4"]) {}

  scan(input: G4MevInput): G4MevOutput {
    const tolerance = input.mevToleranceEth ?? this.config.mevToleranceEth;
    let sandwichRisk: MevReport["sandwichRisk"] = "none";
    let attackerProfitEth = 0;

    for (const step of input.steps) {
      if (step.type !== "swap") continue;
      const slip = step.slippage ?? 0.005;
      const amount = step.amount ?? 1;
      const capital = this.config.sandwichCapitalEth;
      const profit = amount * slip * 0.35 * Math.min(1, amount / capital);
      if (profit > attackerProfitEth) attackerProfitEth = profit;
    }

    if (attackerProfitEth > tolerance * 2) sandwichRisk = "high";
    else if (attackerProfitEth > tolerance) sandwichRisk = "medium";
    else if (attackerProfitEth > tolerance * 0.3) sandwichRisk = "low";

    const hasFlashbots = Boolean(process.env.FLASHBOTS_RPC_URL?.trim());
    const routeRecommendation: MevReport["routeRecommendation"] =
      (sandwichRisk === "high" || sandwichRisk === "medium") && hasFlashbots
        ? "flashbots_protect"
        : sandwichRisk === "low"
          ? "sequencer_private"
          : "public_rpc";

    const report: MevReport = {
      sandwichRisk,
      attackerProfitEth,
      routeRecommendation,
      withinTolerance: attackerProfitEth <= tolerance,
    };

    return { report, gate4Hash: hashJsonPayload(report) };
  }
}

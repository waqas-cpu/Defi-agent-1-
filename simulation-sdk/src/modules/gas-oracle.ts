import type { Hex } from "viem";
import type { Layer2GateConfig } from "../config/layer2-config.js";
import type { EncodedTx } from "./tx-encoder.js";
import type { GasEstimate, TraceResult } from "../types/index.js";
import { hashJsonPayload } from "../crypto/hash.js";

export interface G3GasInput {
  traces: TraceResult[];
  encodedTxs: EncodedTx[];
  gasBudgetWei?: bigint;
}

export interface G3GasOutput {
  estimate: GasEstimate;
  gate3Hash: Hex;
}

export class GasOracle {
  constructor(private readonly config: Layer2GateConfig["gate3"]) {}

  estimate(input: G3GasInput): G3GasOutput {
    const l2Gas = input.traces.reduce((sum, t) => sum + (t.gasUsed ?? 150_000n), 0n);
    const l2CostWei = l2Gas * 100_000_000n;

    let calldataBytes = 0;
    for (const tx of input.encodedTxs) {
      calldataBytes += (tx.data.length - 2) / 2;
    }
    const l1DataCostWei =
      BigInt(calldataBytes) * this.config.l1CalldataGasPerByte * 30_000_000_000n;
    const blobCostWei = BigInt(Math.ceil(calldataBytes / 131072)) * this.config.blobGasPerByte;
    const totalWei = l2CostWei + l1DataCostWei + blobCostWei;

    const budget = input.gasBudgetWei ?? this.config.maxGasWei;
    const suggestions: string[] = [];
    if (calldataBytes > 200) {
      suggestions.push("Consider EIP-4844 blob encoding for L1 calldata savings");
    }
    if (totalWei > budget / 2n) {
      suggestions.push("Gas exceeds 50% of budget — reduce step count or batch swaps");
    }

    const estimate: GasEstimate = {
      l2Gas,
      l2CostWei,
      l1DataCostWei,
      blobCostWei,
      totalWei,
      withinBudget: totalWei <= budget,
      suggestions,
    };

    return { estimate, gate3Hash: hashJsonPayload(estimate) };
  }
}

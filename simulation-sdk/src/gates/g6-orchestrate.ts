import { hashConcat, hashJsonPayload } from "../crypto/hash.js";
import type { EncodedTx } from "../modules/tx-encoder.js";
import type {
  GasEstimate,
  L1AgentBundle,
  L2Network,
  MevReport,
  SimulationMode,
  TraceResult,
  ValidatedExecutionPlan,
} from "../types/index.js";
import type { Hex } from "viem";

export interface G6SimOrchestrationInput {
  network: L2Network;
  mode: SimulationMode;
  forkBlockNumber?: bigint;
  agentBundle: L1AgentBundle;
  traces: TraceResult[];
  encodedTxs: EncodedTx[];
  gas: GasEstimate;
  mev: MevReport;
  proofs: { g1: Hex; g2: Hex; g3: Hex; g4: Hex; g5: Hex };
}

export interface G6SimOrchestrationOutput {
  validatedPlan: ValidatedExecutionPlan;
  bundleHash: Hex;
}

export function gate6SimOrchestrate(input: G6SimOrchestrationInput): G6SimOrchestrationOutput {
  const simulatedAt = new Date().toISOString();
  const steps = input.encodedTxs.map((tx, stepIndex) => ({
    stepIndex,
    calldata: tx.data,
    to: tx.to,
    value: tx.value,
    gasLimit: input.traces[stepIndex]?.gasUsed ?? 300_000n,
  }));

  const validatedPlan: ValidatedExecutionPlan = {
    version: "l2-v1",
    network: input.network,
    steps,
    proofs: input.proofs,
    l1BundleProofs: input.agentBundle.proofs,
    metadata: {
      simulatedAt,
      simulationMode: input.mode,
      ...(input.forkBlockNumber !== undefined
        ? { forkBlockNumber: input.forkBlockNumber.toString() }
        : {}),
    },
  };

  const bundleHash = hashConcat([
    input.proofs.g1,
    input.proofs.g2,
    input.proofs.g3,
    input.proofs.g4,
    input.proofs.g5,
    hashJsonPayload(validatedPlan.steps),
  ]);

  return { validatedPlan, bundleHash };
}

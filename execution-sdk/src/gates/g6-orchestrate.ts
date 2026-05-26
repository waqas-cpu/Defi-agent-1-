import { hashConcat, hashJsonPayload } from "../crypto/hash.js";
import type {
  ExecutionBundle,
  ExecutionStepReceipt,
  GateResult,
  L3SignedBundle,
  L4Network,
  NonceStatusUpdate,
  RoutingDecision,
  TransactionApprovalRequest,
  SafeTransactionStatus,
} from "../types/index.js";
import type { Address, Hex } from "viem";

export interface G6OrchestrationInput {
  network: L4Network;
  dryRun: boolean;
  account: Address;
  liveMode: boolean;
  bundle: L3SignedBundle;
  approvals: TransactionApprovalRequest[];
  routing: RoutingDecision[];
  nonceUpdates: NonceStatusUpdate[];
  safe: SafeTransactionStatus;
  receipts: ExecutionStepReceipt[];
  gateHashes: { g0: Hex; g1: Hex; g2: Hex; g3: Hex; g4: Hex; g5: Hex };
}

export function gate6Orchestrate(input: G6OrchestrationInput): {
  executionBundle: ExecutionBundle;
  g6Hash: Hex;
} {
  const g6Hash = hashConcat([
    input.gateHashes.g0,
    input.gateHashes.g1,
    input.gateHashes.g2,
    input.gateHashes.g3,
    input.gateHashes.g4,
    input.gateHashes.g5,
    hashJsonPayload(input.receipts),
  ]);

  const executionBundle: ExecutionBundle = {
    version: "l4-v1",
    chainId: input.bundle.chainId,
    network: input.network,
    dryRun: input.dryRun,
    approvals: input.approvals,
    routing: input.routing,
    nonceUpdates: input.nonceUpdates,
    safe: input.safe,
    receipts: input.receipts,
    proofs: { ...input.gateHashes, g6: g6Hash },
    l3Proofs: input.bundle.proofs,
    metadata: {
      executedAt: new Date().toISOString(),
      account: input.account,
      liveMode: input.liveMode,
    },
  };

  return { executionBundle, g6Hash };
}

export function scoreExecutionReadiness(gates: GateResult[]): number {
  const passed = gates.filter((g) => g.passed).length;
  return Math.round((passed / Math.max(gates.length, 1)) * 100);
}

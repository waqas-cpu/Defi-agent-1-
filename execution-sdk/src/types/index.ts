import type { Address, Hex } from "viem";

/** L3 handoff — mirrors pqc-sdk SignedExecutionBundle */
export interface L3SignedBundle {
  version: "l3-v1";
  chainId: number;
  validatedPlan: L2ValidatedPlan;
  dilithium: {
    scheme: "ML-DSA-65";
    value: string;
    txBoundHash: Hex;
    pubkeyFingerprint: Hex;
    timestamp: number;
  };
  proofs: {
    g0: Hex;
    g1: Hex;
    g2: Hex;
    g3: Hex;
    g4: Hex;
    g5: Hex;
    g6: Hex;
  };
  readyForExecution: boolean;
  metadata: {
    signedAt: string;
    quantumReadinessScore: number;
    cryptoSuite: string;
  };
  safe?: {
    threshold: number;
    guardians: string[];
    signaturesCollected: number;
    passed: boolean;
  };
  zk?: { compliant: boolean; mode: string };
}

export interface L2ValidatedPlan {
  version: "l2-v1";
  network: L4Network;
  steps: Array<{
    stepIndex: number;
    calldata: Hex;
    to: Address;
    value: bigint;
    gasLimit: bigint;
  }>;
  proofs: Record<string, Hex>;
  metadata: { simulatedAt: string; simulationMode: string };
}

export type L4Network = "ethereum_sepolia" | "arbitrum_sepolia" | "zksync_sepolia";

export type MevRoute =
  | "flashbots_protect"
  | "sequencer_private"
  | "zksync_aa_priority"
  | "public_rpc";

export interface BuiltTransaction {
  stepIndex: number;
  to: Address;
  data: Hex;
  value: bigint;
  gas: bigint;
  chainId: number;
  type: "eip1559";
}

export interface TransactionApprovalRequest {
  stepIndex: number;
  txHash: Hex;
  built: BuiltTransaction;
  simulatedSuccess: boolean;
  simulatedGas: bigint;
  revertReason?: string;
  riskFlags: string[];
}

export interface RoutingDecision {
  stepIndex: number;
  route: MevRoute;
  reason: string;
  privateRequired: boolean;
}

export interface NonceStatusUpdate {
  stepIndex: number;
  nonce: number;
  status: "queued" | "pending" | "confirmed" | "stuck" | "dry_run";
  txHash?: Hex;
}

export interface SafeTransactionStatus {
  required: boolean;
  threshold: number;
  signaturesCollected: number;
  passed: boolean;
  status: "not_required" | "pending_approvals" | "ready_to_execute" | "rejected";
}

export interface ExecutionStepReceipt {
  stepIndex: number;
  txHash: Hex;
  status: "dry_run" | "submitted" | "confirmed" | "failed";
  nonce: number;
  route: MevRoute;
  blockNumber?: bigint;
  gasUsed?: bigint;
  error?: string;
}

export interface ExecutionBundle {
  version: "l4-v1";
  chainId: number;
  network: L4Network;
  dryRun: boolean;
  approvals: TransactionApprovalRequest[];
  routing: RoutingDecision[];
  nonceUpdates: NonceStatusUpdate[];
  safe: SafeTransactionStatus;
  receipts: ExecutionStepReceipt[];
  proofs: {
    g0: Hex;
    g1: Hex;
    g2: Hex;
    g3: Hex;
    g4: Hex;
    g5: Hex;
    g6: Hex;
  };
  l3Proofs: L3SignedBundle["proofs"];
  metadata: {
    executedAt: string;
    account: Address;
    liveMode: boolean;
  };
}

export type GateSeverity = "INFO" | "WARNING" | "HIGH" | "CRITICAL";

export interface GateResult {
  gateId: string;
  passed: boolean;
  severity: GateSeverity;
  violations: string[];
  metadata?: Record<string, unknown>;
  timestamp: number;
}

export type ExecutionSubsystemId = "builder" | "nonce" | "mev" | "safe" | "transport";

export interface SubsystemMetrics {
  durationMs: number;
  status: "healthy" | "degraded" | "offline";
}

export interface Layer4Request {
  signedBundle: L3SignedBundle;
  account?: Address;
  txValueUsd?: number;
  mevToleranceEth?: number;
  gasBudgetWei?: bigint;
  dryRun?: boolean;
  /** Sandwich risk from L2 mev report */
  mevSandwichRisk?: "none" | "low" | "medium" | "high";
}

export interface Layer4Response {
  requestId: string;
  executed: boolean;
  dryRun: boolean;
  executionBundle?: ExecutionBundle;
  gateResults: GateResult[];
  overallPassed: boolean;
  errors?: Array<{ code: string; message: string; gate?: string }>;
  subsystemMetrics: Record<ExecutionSubsystemId, SubsystemMetrics>;
  totalDurationMs: number;
}

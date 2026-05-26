import type { Address, Hex } from "viem";

/** L2 handoff — mirrors simulation-sdk ValidatedExecutionPlan */
export interface L2ValidatedPlan {
  version: "l2-v1";
  network: string;
  steps: Array<{
    stepIndex: number;
    calldata: Hex;
    to: Address;
    value: bigint;
    gasLimit: bigint;
  }>;
  proofs: {
    g1: Hex;
    g2: Hex;
    g3: Hex;
    g4: Hex;
    g5: Hex;
  };
  l1BundleProofs: Record<string, Hex>;
  metadata: {
    forkBlockNumber?: string;
    simulatedAt: string;
    simulationMode: string;
  };
}

export interface Layer2Handoff {
  requestId: string;
  readyForSigning: boolean;
  validatedPlan?: L2ValidatedPlan;
  gateHashes?: Record<string, Hex>;
  gasEstimate?: { totalWei: bigint };
}

export interface Layer3Request {
  layer2: Layer2Handoff;
  chainId: number;
  txValueUsd?: number;
  guardianSignatures?: Record<string, string>;
  encryptPayload?: boolean;
  /** Only for contract deployments — triggers SPHINCS+ (G3) */
  deployBytecode?: Hex;
  expectedLifetimeYears?: number;
  complianceInputs?: {
    positionSize: bigint;
    riskThreshold: bigint;
    maxSlippageBps: bigint;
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

export type PqcSubsystemId = "tss" | "sce" | "dsv" | "zce" | "co";

export interface SubsystemMetrics {
  durationMs: number;
  status: "healthy" | "degraded" | "offline";
}

export interface PQSignatureBundle {
  scheme: "ML-DSA-65";
  value: string;
  txBoundHash: Hex;
  pubkeyFingerprint: Hex;
  timestamp: number;
}

export interface KyberChannelProof {
  contextLabel: string;
  ciphertext: string;
  pubkeyFingerprint: Hex;
}

export interface DeployAttestation {
  scheme: "SLH-DSA-SHAKE-256s";
  bytecodeHash: Hex;
  signature: string;
  signatureSize: number;
}

export interface ZKComplianceProof {
  mode: "mock" | "noir";
  circuitHash: Hex;
  proof: string;
  publicInputs: string[];
  compliant: boolean;
}

export interface SignedExecutionBundle {
  version: "l3-v1";
  chainId: number;
  validatedPlan: L2ValidatedPlan;
  dilithium: PQSignatureBundle;
  kyber?: KyberChannelProof;
  sphincs?: DeployAttestation;
  zk?: ZKComplianceProof;
  safe?: {
    threshold: number;
    guardians: string[];
    signaturesCollected: number;
    passed: boolean;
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
}

export interface Layer3Response {
  requestId: string;
  readyForExecution: boolean;
  signedBundle?: SignedExecutionBundle;
  gateResults: GateResult[];
  overallPassed: boolean;
  recommendedAction: "proceed" | "halt" | "fallback_to_classical";
  quantumReadinessScore: number;
  subsystemMetrics: Record<PqcSubsystemId, SubsystemMetrics>;
  errors?: Array<{ code: string; message: string; gate?: string }>;
  totalDurationMs: number;
}

export interface PQCIntegrationReport {
  runId: string;
  layer: "PQC";
  gates: GateResult[];
  overallPassed: boolean;
  recommendedAction: "proceed" | "halt" | "fallback_to_classical";
  quantumReadinessScore: number;
}

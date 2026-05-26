import { hashConcat, hashJsonPayload } from "../crypto/hash.js";
import type {
  DeployAttestation,
  GateResult,
  KyberChannelProof,
  L2ValidatedPlan,
  PQSignatureBundle,
  SignedExecutionBundle,
  ZKComplianceProof,
} from "../types/index.js";
import type { Hex } from "viem";

export interface G6OrchestrationInput {
  chainId: number;
  validatedPlan: L2ValidatedPlan;
  dilithium: PQSignatureBundle;
  gateHashes: { g0: Hex; g1: Hex; g2: Hex; g3: Hex; g4: Hex; g5: Hex };
  kyber?: KyberChannelProof;
  sphincs?: DeployAttestation;
  zk?: ZKComplianceProof;
  safe?: SignedExecutionBundle["safe"];
  cryptoSuite: string;
  quantumReadinessScore: number;
}

export function gate6Orchestrate(input: G6OrchestrationInput): {
  signedBundle: SignedExecutionBundle;
  g6Hash: Hex;
} {
  const signedAt = new Date().toISOString();
  const g6Hash = hashConcat([
    input.gateHashes.g0,
    input.gateHashes.g1,
    input.gateHashes.g2,
    input.gateHashes.g3,
    input.gateHashes.g4,
    input.gateHashes.g5,
    hashJsonPayload(input.dilithium),
  ]);

  const signedBundle: SignedExecutionBundle = {
    version: "l3-v1",
    chainId: input.chainId,
    validatedPlan: input.validatedPlan,
    dilithium: input.dilithium,
    proofs: { ...input.gateHashes, g6: g6Hash },
    readyForExecution: true,
    metadata: {
      signedAt,
      quantumReadinessScore: input.quantumReadinessScore,
      cryptoSuite: input.cryptoSuite,
    },
  };

  if (input.kyber) signedBundle.kyber = input.kyber;
  if (input.sphincs) signedBundle.sphincs = input.sphincs;
  if (input.zk) signedBundle.zk = input.zk;
  if (input.safe) signedBundle.safe = input.safe;

  return { signedBundle, g6Hash };
}

export function scoreQuantumReadiness(gates: GateResult[]): number {
  const critical = gates.filter((g) => g.severity === "CRITICAL");
  const passedCritical = critical.filter((g) => g.passed).length;
  const allPassed = gates.filter((g) => g.passed).length;
  const base = critical.length ? (passedCritical / critical.length) * 70 : 70;
  const bonus = (allPassed / Math.max(gates.length, 1)) * 30;
  return Math.round(Math.min(100, base + bonus));
}

export function recommendedAction(
  gates: GateResult[]
): "proceed" | "halt" | "fallback_to_classical" {
  const blockingFail = gates.some(
    (g) => !g.passed && (g.severity === "CRITICAL" || g.severity === "HIGH")
  );
  if (blockingFail) {
    const onlyZk = gates.every(
      (g) => g.passed || g.gateId.startsWith("PQC-GATE-04") || g.gateId.startsWith("PQC-GATE-03")
    );
    return onlyZk ? "fallback_to_classical" : "halt";
  }
  return "proceed";
}

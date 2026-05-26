import type { Layer3GateConfig } from "../config/layer3-config.js";
import {
  evaluateCompliance,
  generateComplianceProof,
  loadCircuitSource,
  type ComplianceInputs,
} from "../modules/zk-compliance.js";
import type { GateResult } from "../types/index.js";

export async function runZKCircuitGate(
  config: Layer3GateConfig["gate4"],
  inputs: ComplianceInputs
): Promise<GateResult> {
  const violations: string[] = [];
  const start = performance.now();

  const circuitSource = await loadCircuitSource();
  if (!circuitSource.includes("fn main(")) {
    violations.push("CIRCUIT_SYNTAX: Missing main entry point in Noir circuit");
  }

  const evalResult = evaluateCompliance(inputs);
  if (!evalResult.compliant) {
    for (const v of evalResult.violations) {
      violations.push(`COMPLIANCE: ${v}`);
    }
  }

  const proof = await generateComplianceProof(inputs, config.mockZk);
  const proofTime = performance.now() - start;

  if (proofTime > config.maxProofMs) {
    violations.push(`PROOF_TIME_EXCESSIVE: ${proofTime.toFixed(0)}ms > ${config.maxProofMs}ms budget`);
  }
  if (proof.proof.length > config.maxProofBytes) {
    violations.push(`PROOF_SIZE_EXCESSIVE: ${proof.proof.length}B > ${config.maxProofBytes}B calldata budget`);
  }

  if (!config.mockZk && !process.env.PQC_ZK_PROVER_URL) {
    violations.push("VERIFIER_MISSING: PQC_ZK_PROVER_URL required for live Noir proofs");
  }

  return {
    gateId: "PQC-GATE-04",
    passed: violations.length === 0,
    severity: "HIGH",
    violations,
    metadata: {
      mode: proof.mode,
      proofTime,
      proofSize: proof.proof.length,
      commitmentScheme: "BDLOP",
      compliant: proof.compliant,
    },
    timestamp: Date.now(),
  };
}

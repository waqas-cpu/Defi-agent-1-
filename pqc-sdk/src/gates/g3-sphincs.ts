import type { Layer3GateConfig } from "../config/layer3-config.js";
import { signDeploymentBytecode, verifyDeployment } from "../modules/sphincs-deployer.js";
import type { GateResult } from "../types/index.js";
import type { Hex } from "viem";

export function runSPHINCSDeployGate(
  config: Layer3GateConfig["gate3"],
  ctx: {
    deployBytecode: Hex;
    secretKey: Uint8Array;
    publicKey: Uint8Array;
    expectedLifetimeYears: number;
  }
): GateResult {
  const violations: string[] = [];

  if (!ctx.deployBytecode || ctx.deployBytecode.length < 100) {
    violations.push("DEPLOY_BYTECODE_INVALID: SPHINCS+ requires valid deployment bytecode");
  }
  if (ctx.expectedLifetimeYears < config.minLifetimeYears) {
    violations.push(
      `LIFETIME_TOO_SHORT: SPHINCS+ reserved for >${config.minLifetimeYears} year attestations`
    );
  }

  let attestation;
  try {
    attestation = signDeploymentBytecode(
      ctx.secretKey,
      ctx.deployBytecode,
      ctx.expectedLifetimeYears
    );
  } catch (e) {
    violations.push((e as Error).message);
    return {
      gateId: "PQC-GATE-03",
      passed: false,
      severity: "HIGH",
      violations,
      timestamp: Date.now(),
    };
  }

  if (attestation.signatureSize > config.maxSigBytes) {
    violations.push(
      `SIG_SIZE_EXCESSIVE: ${attestation.signatureSize}B exceeds ${config.maxSigBytes}B IDE threshold`
    );
  }

  const sigBytes = Uint8Array.from(Buffer.from(attestation.signature, "hex"));
  if (!verifyDeployment(ctx.publicKey, attestation.bytecodeHash, sigBytes)) {
    violations.push("SIGNATURE_INVALID: SPHINCS+ sign/verify round-trip failed");
  }

  return {
    gateId: "PQC-GATE-03",
    passed: violations.length === 0,
    severity: "HIGH",
    violations,
    metadata: {
      algorithm: "SLH-DSA-SHAKE-256s",
      signatureSize: attestation.signatureSize,
      standard: "FIPS 205",
    },
    timestamp: Date.now(),
  };
}

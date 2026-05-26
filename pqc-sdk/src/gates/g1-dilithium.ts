import type { Layer3GateConfig } from "../config/layer3-config.js";
import {
  ML_DSA65_PUB,
  ML_DSA65_SEC,
  ML_DSA65_SIG,
  generateDilithiumKeypair,
  roundTripCheck,
} from "../modules/dilithium-signer.js";
import { EncryptedKeystore } from "../keystore/encrypted-keystore.js";
import type { GateResult } from "../types/index.js";
import type { Hex } from "viem";

export async function runDilithiumKeyGenGate(
  keystore = EncryptedKeystore.fromEnv()
): Promise<GateResult> {
  const violations: string[] = [];
  const keys = generateDilithiumKeypair();

  if (keys.publicKey.length !== ML_DSA65_PUB) {
    violations.push(`PUBKEY_SIZE_INVALID: expected ${ML_DSA65_PUB}B, got ${keys.publicKey.length}B`);
  }
  if (keys.secretKey.length !== ML_DSA65_SEC) {
    violations.push(`SECKEY_SIZE_INVALID: expected ${ML_DSA65_SEC}B, got ${keys.secretKey.length}B`);
  }
  if (!roundTripCheck(keys)) {
    violations.push("KEYPAIR_INCONSISTENT: Sign/verify round-trip failed");
  }

  const testMsg = new TextEncoder().encode("agentic-ide-dilithium-gate-test");
  const { ml_dsa65 } = await import("@noble/post-quantum/ml-dsa.js");
  const testSig = ml_dsa65.sign(testMsg, keys.secretKey);
  if (testSig.length !== ML_DSA65_SIG) {
    violations.push(`SIG_SIZE_INVALID: expected ${ML_DSA65_SIG}B, got ${testSig.length}B`);
  }

  const encrypted = await keystore.isEncryptedVolume();
  if (!encrypted && process.env.PQC_ALLOW_EPHEMERAL_KEYSTORE !== "1") {
    violations.push("KEYSTORE_UNENCRYPTED: Secret key must be stored in encrypted volume/HSM");
  }

  return {
    gateId: "PQC-GATE-01",
    passed: violations.length === 0,
    severity: "CRITICAL",
    violations,
    metadata: { algorithm: "ML-DSA-65", standard: "FIPS 204" },
    timestamp: Date.now(),
  };
}

export function runDilithiumTxSignGate(
  config: Layer3GateConfig["gate1"],
  ctx: { planHash: Hex; chainId: number; txValueUsd: number }
): GateResult {
  const violations: string[] = [];

  if (!ctx.planHash.match(/^0x[a-fA-F0-9]{64}$/)) {
    violations.push("TXHASH_INVALID: Must be 32-byte hex");
  }

  const threshold = parseInt(process.env.PQC_SAFE_THRESHOLD || "2", 10);
  const guardians = (process.env.PQC_SAFE_GUARDIANS || "").split(",").filter(Boolean);
  if (guardians.length < threshold) {
    violations.push(`GUARDIAN_INSUFFICIENT: ${guardians.length} guardians < threshold ${threshold}`);
  }

  if (ctx.txValueUsd > 50_000 && threshold < 2) {
    violations.push("VALUE_THRESHOLD: >$50k tx requires Dilithium multi-sig guardian approval");
  }

  return {
    gateId: "PQC-GATE-01-SIGN",
    passed: violations.length === 0,
    severity: "HIGH",
    violations,
    metadata: { chainId: ctx.chainId, threshold, dilithiumLevel: config.dilithiumLevel },
    timestamp: Date.now(),
  };
}

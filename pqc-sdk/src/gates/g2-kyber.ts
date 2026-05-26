import type { Layer3GateConfig } from "../config/layer3-config.js";
import {
  ML_KEM768_CT,
  ML_KEM768_PUB,
  ML_KEM768_SEC,
  encapsulateForContext,
  decapsulateForContext,
} from "../modules/kyber-channel.js";
import type { GateResult } from "../types/index.js";

export function runKyberKEMGate(
  config: Layer3GateConfig["gate2"],
  recipientPublicKey: Uint8Array,
  contextLabel: string
): GateResult {
  const violations: string[] = [];

  if (recipientPublicKey.length !== ML_KEM768_PUB) {
    violations.push(`PUBKEY_SIZE_INVALID: expected ${ML_KEM768_PUB}B, got ${recipientPublicKey.length}B`);
  }

  let cipherText: Uint8Array;
  let sharedSecret: Uint8Array;
  let aesKey: Uint8Array;
  try {
    const r = encapsulateForContext(recipientPublicKey, contextLabel);
    cipherText = r.cipherText;
    sharedSecret = r.sharedSecret;
    aesKey = r.aesKey;
  } catch (e) {
    violations.push(`ENCAPSULATE_FAILED: ${(e as Error).message}`);
    return {
      gateId: "PQC-GATE-02",
      passed: false,
      severity: "CRITICAL",
      violations,
      timestamp: Date.now(),
    };
  }

  if (cipherText.length !== ML_KEM768_CT) {
    violations.push(`CT_SIZE_INVALID: expected ${ML_KEM768_CT}B, got ${cipherText.length}B`);
  }
  if (sharedSecret.length !== 32) {
    violations.push(`SS_LENGTH_INVALID: expected 32B, got ${sharedSecret.length}B`);
  }
  if (aesKey.length !== 32) {
    violations.push("HKDF_OUTPUT_INVALID: AES-256-GCM key must be 32 bytes");
  }
  if (!config.allowedContexts.includes(contextLabel)) {
    violations.push(`CONTEXT_UNAUTHORIZED: ${contextLabel} not in allowlist`);
  }

  return {
    gateId: "PQC-GATE-02",
    passed: violations.length === 0,
    severity: "HIGH",
    violations,
    metadata: {
      algorithm: "ML-KEM-768",
      ciphertextSize: cipherText.length,
      sharedSecretSize: sharedSecret.length,
      standard: "FIPS 203",
    },
    timestamp: Date.now(),
  };
}

export function runKyberDecapsGate(
  secretKey: Uint8Array,
  cipherText: Uint8Array,
  contextLabel: string
): GateResult {
  const violations: string[] = [];

  if (secretKey.length !== ML_KEM768_SEC) {
    violations.push(`SECKEY_SIZE_INVALID: expected ${ML_KEM768_SEC}B, got ${secretKey.length}B`);
  }
  if (cipherText.length !== ML_KEM768_CT) {
    violations.push(`CT_SIZE_INVALID: expected ${ML_KEM768_CT}B, got ${cipherText.length}B`);
  }

  try {
    const aesKey = decapsulateForContext(secretKey, cipherText, contextLabel);
    if (aesKey.length !== 32) {
      violations.push(`SS_LENGTH_INVALID: expected 32B derived key, got ${aesKey.length}B`);
    }
  } catch (e) {
    violations.push(`DECAPSULATE_FAILED: ${(e as Error).message}`);
    return {
      gateId: "PQC-GATE-02-DECAPS",
      passed: false,
      severity: "CRITICAL",
      violations,
      timestamp: Date.now(),
    };
  }

  return {
    gateId: "PQC-GATE-02-DECAPS",
    passed: violations.length === 0,
    severity: "HIGH",
    violations,
    timestamp: Date.now(),
  };
}

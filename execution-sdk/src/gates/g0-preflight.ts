import type { Layer4GateConfig } from "../config/layer4-config.js";
import { isProductionEnv } from "../config/resolve-config.js";
import { isValidExecutionPrivateKey } from "../crypto/private-key.js";
import { resolveNetwork } from "../registry/network-registry.js";
import type { GateResult, L3SignedBundle } from "../types/index.js";
const REQUIRED_DEV = ["EXECUTION_PRIVATE_KEY"];
const REQUIRED_PROD = [...REQUIRED_DEV, "ETH_RPC_URL", "ARBITRUM_RPC_URL"];

export function runExecEnvGate(strict: boolean): GateResult {
  const required = strict ? REQUIRED_PROD : REQUIRED_DEV;
  const missing = required.filter((k) => !process.env[k]?.trim());
  const violations = missing.map((k) => `MISSING_ENV: ${k}`);

  const pk = process.env.EXECUTION_PRIVATE_KEY?.trim();
  if (pk && !isValidExecutionPrivateKey(pk)) {
    violations.push(
      "INVALID_ENV: EXECUTION_PRIVATE_KEY must be 0x + 64 hex digits (32 bytes)"
    );
  }

  if (strict && process.env.EXECUTION_LIVE !== "true") {
    violations.push("EXECUTION_LIVE must be true in production broadcast mode");
  }

  return {
    gateId: "EXEC-GATE-00-ENV",
    passed: violations.length === 0,
    severity: strict ? "CRITICAL" : "WARNING",
    violations,
    timestamp: Date.now(),
  };
}

export function runL3HandoffGate(bundle: L3SignedBundle): GateResult {
  const violations: string[] = [];

  if (!bundle.readyForExecution) {
    violations.push("L3_NOT_READY: signedBundle.readyForExecution is false");
  }
  if (bundle.version !== "l3-v1") {
    violations.push(`L3_VERSION: expected l3-v1, got ${bundle.version}`);
  }
  if (!bundle.dilithium?.value || bundle.dilithium.scheme !== "ML-DSA-65") {
    violations.push("PQC_MANDATORY: ML-DSA-65 dilithium signature required (Rule 2)");
  }
  if (!bundle.validatedPlan?.steps?.length) {
    violations.push("PLAN_EMPTY: validatedPlan has no steps");
  }
  if (!resolveNetwork(bundle.chainId)) {
    violations.push(`CHAIN_UNSUPPORTED: chainId ${bundle.chainId}`);
  }
  if (bundle.zk && bundle.zk.compliant === false) {
    violations.push("ZK_COMPLIANCE_FAILED: strategy compliance proof failed");
  }

  return {
    gateId: "EXEC-GATE-00",
    passed: violations.length === 0,
    severity: "CRITICAL",
    violations,
    metadata: {
      chainId: bundle.chainId,
      steps: bundle.validatedPlan?.steps?.length,
      pqcFingerprint: bundle.dilithium?.pubkeyFingerprint,
    },
    timestamp: Date.now(),
  };
}

export function gate0Preflight(
  config: Layer4GateConfig,
  bundle: L3SignedBundle
): GateResult[] {
  return [
    runL3HandoffGate(bundle),
    runExecEnvGate(config.gate0.strictEnv || isProductionEnv()),
  ];
}

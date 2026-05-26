import type { Layer3GateConfig } from "../config/layer3-config.js";
import { assertProductionKeystorePassword } from "../config/resolve-config.js";
import { CryptoOrchestrator } from "../modules/crypto-orchestrator.js";
import type { GateResult } from "../types/index.js";

const REQUIRED_STRICT = [
  "PQC_KEYSTORE_PATH",
  "PQC_DILITHIUM_LEVEL",
  "PQC_KYBER_LEVEL",
  "PQC_SAFE_THRESHOLD",
  "PQC_SAFE_GUARDIANS",
] as const;

const RECOMMENDED = [
  "PQC_KEYSTORE_PASSWORD",
  "PQC_ZK_PROVER_URL",
] as const;

export function runEnvGate(strict: boolean): GateResult {
  const missing = REQUIRED_STRICT.filter((k) => !process.env[k]);
  const violations = strict
    ? missing.map((k) => `MISSING_ENV: ${k} — PQC layer cannot initialize`)
    : missing.length
      ? [`ENV_SOFT: using defaults for ${missing.join(", ")}`]
      : [];

  if (!strict && !process.env.PQC_KEYSTORE_PATH) {
    process.env.PQC_KEYSTORE_PATH ??= "pqc-sdk/.keystore/keys.enc.json";
  }
  if (!process.env.PQC_DILITHIUM_LEVEL) process.env.PQC_DILITHIUM_LEVEL = "3";
  if (!process.env.PQC_KYBER_LEVEL) process.env.PQC_KYBER_LEVEL = "768";
  if (!process.env.PQC_SAFE_THRESHOLD) process.env.PQC_SAFE_THRESHOLD = "2";
  if (!process.env.PQC_SAFE_GUARDIANS) {
    process.env.PQC_SAFE_GUARDIANS =
      "0x0000000000000000000000000000000000000001,0x0000000000000000000000000000000000000002,0x0000000000000000000000000000000000000003";
  }

  for (const k of RECOMMENDED) {
    if (!process.env[k]) violations.push(`RECOMMENDED_ENV: ${k} not set`);
  }

  if (strict) {
    try {
      assertProductionKeystorePassword();
    } catch (e) {
      violations.push(
        e instanceof Error ? e.message : "PQC_KEYSTORE_PASSWORD invalid for production"
      );
    }
    if (process.env.PQC_FAST_MODE === "1") {
      violations.push("PQC_FAST_MODE must not be enabled in strict production env");
    }
  }

  return {
    gateId: "PQC-GATE-00-ENV",
    passed: strict ? violations.filter((v) => v.startsWith("MISSING")).length === 0 : true,
    severity: strict ? "CRITICAL" : "WARNING",
    violations,
    timestamp: Date.now(),
  };
}

export function runDependencyAuditGate(
  _config: Layer3GateConfig["gate0"]
): GateResult {
  const { ok, violations } = CryptoOrchestrator.checkNoblePresent();
  return {
    gateId: "PQC-GATE-00",
    passed: ok,
    severity: "CRITICAL",
    violations,
    metadata: { package: "@noble/post-quantum", expectedVersion: "^0.6.1" },
    timestamp: Date.now(),
  };
}

export function gate0Preflight(config: Layer3GateConfig): GateResult[] {
  return [
    runDependencyAuditGate(config.gate0),
    runEnvGate(config.gate0.strictEnv),
  ];
}

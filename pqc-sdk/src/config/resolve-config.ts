import { defaultLayer3Config, type Layer3GateConfig } from "./layer3-config.js";

export function isProductionEnv(): boolean {
  return (
    process.env.PQC_ENV === "production" ||
    process.env.NODE_ENV === "production"
  );
}

const DEV_PASSWORD = "dev-only-change-in-production";

export function assertProductionKeystorePassword(): void {
  if (!isProductionEnv()) return;
  const pw = process.env.PQC_KEYSTORE_PASSWORD?.trim();
  if (!pw || pw === DEV_PASSWORD) {
    throw new Error(
      "PQC_KEYSTORE_PASSWORD must be set to a strong secret when PQC_ENV=production"
    );
  }
}

function mergeConfig(partial?: Partial<Layer3GateConfig>): Layer3GateConfig {
  if (!partial) return { ...defaultLayer3Config };
  return {
    ...defaultLayer3Config,
    ...partial,
    gate0: { ...defaultLayer3Config.gate0, ...partial.gate0 },
    gate1: { ...defaultLayer3Config.gate1, ...partial.gate1 },
    gate2: { ...defaultLayer3Config.gate2, ...partial.gate2 },
    gate3: { ...defaultLayer3Config.gate3, ...partial.gate3 },
    gate4: { ...defaultLayer3Config.gate4, ...partial.gate4 },
    gate5: { ...defaultLayer3Config.gate5, ...partial.gate5 },
    gate6: { ...defaultLayer3Config.gate6, ...partial.gate6 },
    skipSphincsAttestation:
      partial.skipSphincsAttestation ?? defaultLayer3Config.skipSphincsAttestation,
  };
}

/** Runtime config: strict in production, fast-path only when PQC_FAST_MODE=1 in non-prod */
export function resolveLayer3Config(
  partial?: Partial<Layer3GateConfig>
): Layer3GateConfig {
  const prod = isProductionEnv();
  const fast = process.env.PQC_FAST_MODE === "1" && !prod;
  const hasZkProver = Boolean(process.env.PQC_ZK_PROVER_URL?.trim());

  return mergeConfig({
    skipSphincsAttestation: fast,
    gate0: {
      strictEnv: prod,
      skipTarballIntegrity: !prod,
    },
    gate4: {
      mockZk: !hasZkProver && (fast || process.env.PQC_ALLOW_MOCK_ZK === "1"),
      maxProofMs: 1000,
      maxProofBytes: 5000,
    },
    ...partial,
  });
}

export { DEV_PASSWORD };

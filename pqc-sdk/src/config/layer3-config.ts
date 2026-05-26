export interface Layer3GateConfig {
  /** Skip slow SLH-DSA deployment attestation (CI / unit tests) */
  skipSphincsAttestation: boolean;
  gate0: { strictEnv: boolean; skipTarballIntegrity: boolean };
  gate1: { dilithiumLevel: 3 | 5; maxSignMs: number };
  gate2: { kyberLevel: 512 | 768 | 1024; allowedContexts: string[] };
  gate3: { minLifetimeYears: number; maxSigBytes: number };
  gate4: { mockZk: boolean; maxProofMs: number; maxProofBytes: number };
  gate5: { valueThresholdUsd: number; defaultThreshold: number };
  gate6: { cryptoSuite: string };
}

export const defaultLayer3Config: Layer3GateConfig = {
  skipSphincsAttestation: process.env.PQC_FAST_MODE === "1",
  gate0: { strictEnv: false, skipTarballIntegrity: true },
  gate1: { dilithiumLevel: 3, maxSignMs: 50 },
  gate2: {
    kyberLevel: 768,
    allowedContexts: ["defi-agent-v1", "oracle-stream-v2", "inter-agent-v1"],
  },
  gate3: { minLifetimeYears: 10, maxSigBytes: 50_000 },
  gate4: { mockZk: true, maxProofMs: 1000, maxProofBytes: 5000 },
  gate5: { valueThresholdUsd: 50_000, defaultThreshold: 2 },
  gate6: { cryptoSuite: "pq-v1" },
};

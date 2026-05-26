export interface Layer4GateConfig {
  gate0: { strictEnv: boolean };
  gate1: { requireSimTrace: boolean; maxGasPerStep: bigint };
  gate2: { maxInFlight: number; stuckTimeoutMs: number };
  gate3: { mevPrivateThresholdEth: number };
  gate4: { valueThresholdUsd: number };
  gate5: { liveBroadcast: boolean };
  gate6: { bundleVersion: "l4-v1" };
}

export const defaultLayer4Config: Layer4GateConfig = {
  gate0: { strictEnv: false },
  gate1: { requireSimTrace: true, maxGasPerStep: 2_000_000n },
  gate2: { maxInFlight: 3, stuckTimeoutMs: 30_000 },
  gate3: { mevPrivateThresholdEth: 0.05 },
  gate4: { valueThresholdUsd: 50_000 },
  gate5: { liveBroadcast: process.env.EXECUTION_LIVE === "true" },
  gate6: { bundleVersion: "l4-v1" },
};

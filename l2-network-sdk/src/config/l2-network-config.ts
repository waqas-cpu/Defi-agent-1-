export interface L2NetworkGateConfig {
  gate0: { strictEnv: boolean };
  gate1: {
    maxFeeUsd: number;
    softFinalityMs: number;
    requireNativeAaPaymaster: boolean;
  };
  gate2: {
    maxFeeUsd: number;
    fraudProofDays: number;
    requireFallbackTransport: boolean;
  };
  gate3: {
    sequencerTimeoutMs: number;
    requireDirectSequencerWhenHealthy: boolean;
  };
  gate4: {
    linkTokenEnv: string;
    enforceBridgeMatrix: boolean;
  };
  gate5: { bundleVersion: "l2-net-v1" };
}

export const defaultL2NetworkConfig: L2NetworkGateConfig = {
  gate0: { strictEnv: false },
  gate1: {
    maxFeeUsd: 0.001,
    softFinalityMs: 1000,
    requireNativeAaPaymaster: true,
  },
  gate2: {
    maxFeeUsd: 0.05,
    fraudProofDays: 7,
    requireFallbackTransport: true,
  },
  gate3: {
    sequencerTimeoutMs: 100,
    requireDirectSequencerWhenHealthy: true,
  },
  gate4: {
    linkTokenEnv: "LINK_TOKEN_ADDRESS",
    enforceBridgeMatrix: true,
  },
  gate5: { bundleVersion: "l2-net-v1" },
};

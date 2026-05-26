import type { L2Network } from "../types/index.js";

export interface Layer2GateConfig {
  gate1: {
    defaultNetwork: L2Network;
    rpcTimeoutMs: number;
    maxRpcLatencyMs: number;
  };
  gate2: {
    maxRevertReasonLen: number;
    zeroGasTrace: boolean;
  };
  gate3: {
    maxGasWei: bigint;
    blobGasPerByte: bigint;
    l1CalldataGasPerByte: bigint;
  };
  gate4: {
    mevToleranceEth: number;
    sandwichCapitalEth: number;
  };
  gate5: {
    requireAllStepsSuccess: boolean;
    minProfitabilityBps: number;
  };
  gate6: {
    bundleVersion: "l2-v1";
  };
}

export const defaultLayer2Config: Layer2GateConfig = {
  gate1: {
    defaultNetwork: "arbitrum_sepolia",
    rpcTimeoutMs: 15_000,
    maxRpcLatencyMs: 5000,
  },
  gate2: {
    maxRevertReasonLen: 512,
    zeroGasTrace: true,
  },
  gate3: {
    maxGasWei: 50_000_000_000_000_000n,
    blobGasPerByte: 1n,
    l1CalldataGasPerByte: 16n,
  },
  gate4: {
    mevToleranceEth: 0.1,
    sandwichCapitalEth: 100,
  },
  gate5: {
    requireAllStepsSuccess: true,
    minProfitabilityBps: 0,
  },
  gate6: {
    bundleVersion: "l2-v1",
  },
};

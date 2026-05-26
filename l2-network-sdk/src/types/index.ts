import type { Address, Hex } from "viem";

export type L2NetworkTarget = "zksync" | "arbitrum" | "auto";
export type L2NetworkIntent = "execute" | "swap" | "bridge" | "withdraw_l1";
export type BridgeRouterType = "ccip" | "cctp" | "native" | "across";

export interface GateResult {
  gateId: string;
  passed: boolean;
  severity: "CRITICAL" | "HIGH" | "WARNING" | "INFO";
  violations: string[];
  metadata?: Record<string, unknown>;
  timestamp: number;
}

export interface L2NetworkRequest {
  targetChain: L2NetworkTarget;
  intent: L2NetworkIntent;
  chainId?: number;
  protocol?: string;
  requiresGasAbstraction?: boolean;
  paymasterAddress?: Address;
  estimatedGasWei?: bigint;
  txValueUsd?: number;
  bridge?: {
    type: BridgeRouterType;
    recipient?: Address;
    token?: Address;
    amount?: bigint;
    encodedPayload?: Hex;
  };
  slaFastLiquidity?: boolean;
  dryRun?: boolean;
}

export interface RoutingDecision {
  primary: "zksync" | "arbitrum";
  componentId: string;
  transport: "sequencer_direct" | "public_rpc" | "deterministic";
  sequencerHealthy: boolean;
}

export interface L2NetworkPlan {
  version: "l2-net-v1";
  targetChain: L2NetworkTarget;
  resolvedChain: "zksync" | "arbitrum";
  chainId: number;
  routing: RoutingDecision;
  bridge?: {
    router: BridgeRouterType;
    feeToken?: Address;
    receiverEncoding?: Hex;
  };
  proofs: Record<string, Hex>;
  metadata: {
    plannedAt: string;
    dryRun: boolean;
    liveMode: boolean;
    softFinalityMs: number;
  };
}

export interface L2NetworkResponse {
  requestId: string;
  overallPassed: boolean;
  readyForExecution: boolean;
  dryRun: boolean;
  live: boolean;
  gateResults: GateResult[];
  routing?: RoutingDecision;
  networkPlan?: L2NetworkPlan;
  subsystemMetrics?: Record<L2NetworkSubsystemId, SubsystemMetrics>;
  errors?: Array<{ code: string; message: string; gate?: string }>;
  totalDurationMs: number;
}

export type L2NetworkSubsystemId = "zksync" | "arbitrum" | "sequencer" | "bridge";

export interface SubsystemMetrics {
  durationMs: number;
  status: "healthy" | "degraded" | "offline";
}

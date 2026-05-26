import type { Address, Hex } from "viem";

/** Minimal L1 handoff — mirrors @defi-agent/intelligence-sdk AgentBundle */
export interface L1AgentBundle {
  version: "l1-v1";
  intent: {
    version: "action-tree-v1";
    rootActionId: string;
    actions: Array<{
      id: string;
      type: string;
      protocol: string;
      tokenIn: string;
      tokenOut?: string;
      amountIn: string;
      dependsOn: string[];
      chainId?: number;
      slippageBps?: number;
    }>;
    conditions: unknown[];
  };
  plan: {
    version: "plan-v1";
    steps: SimulationStep[];
    summary?: string;
  };
  proofs: {
    g1: Hex;
    g2: Hex;
    g3: Hex;
    g5: Hex;
  };
  metadata: {
    actorId: string;
    ideSession: string;
    chainId: number;
    timestamp: string;
  };
}

export interface SimulationStep {
  type: "swap" | "supply" | "borrow" | "repay" | "withdraw" | "bridge" | "custom";
  amount?: number;
  from?: string;
  to?: string;
  protocol?: string;
  slippage?: number;
  estimatedOutput?: number;
  chainId?: number;
  metadata?: Record<string, unknown>;
}

export type L2Network = "ethereum_sepolia" | "arbitrum_sepolia" | "zksync_sepolia";
export type SimulationMode = "fork" | "rpc_call" | "deterministic";

export interface Layer2Request {
  agentBundle: L1AgentBundle;
  /** Wallet to impersonate on fork */
  account?: Address;
  network?: L2Network;
  forkBlockNumber?: bigint;
  gasBudgetWei?: bigint;
  mevToleranceEth?: number;
  forceMode?: SimulationMode;
}

export interface Layer2Response {
  requestId: string;
  readyForSigning: boolean;
  simulationMode: SimulationMode;
  network: L2Network;
  forkBlockNumber?: bigint;
  traceResults: TraceResult[];
  gasEstimate: GasEstimate;
  mevReport: MevReport;
  gateHashes: {
    g1: Hex;
    g2: Hex;
    g3: Hex;
    g4: Hex;
    g5: Hex;
    g6?: Hex;
  };
  validatedPlan?: ValidatedExecutionPlan;
  errors?: Array<{ code: string; message: string; gate?: string; stepIndex?: number }>;
  subsystemMetrics: Record<SimulationSubsystemId, SubsystemMetrics>;
  totalDurationMs: number;
}

export type SimulationSubsystemId = "fork" | "trace" | "gas" | "mev";

export interface SubsystemMetrics {
  durationMs: number;
  status: "healthy" | "degraded" | "offline";
}

export interface TraceResult {
  stepIndex: number;
  stepType: string;
  success: boolean;
  gasUsed?: bigint;
  revertReason?: string;
  callTree?: CallFrame[];
  stateDiffs?: StateDiff[];
  logs?: Array<{ address: Address; topics: Hex[]; data: Hex }>;
  calldata?: Hex;
  to?: Address;
}

export interface CallFrame {
  from: Address;
  to: Address;
  type: "call" | "delegatecall" | "staticcall";
  gasUsed?: bigint;
  error?: string;
}

export interface StateDiff {
  address: Address;
  slot: Hex;
  before: Hex;
  after: Hex;
}

export interface GasEstimate {
  l2Gas: bigint;
  l2CostWei: bigint;
  l1DataCostWei: bigint;
  blobCostWei: bigint;
  totalWei: bigint;
  withinBudget: boolean;
  suggestions: string[];
}

export interface MevReport {
  sandwichRisk: "none" | "low" | "medium" | "high";
  attackerProfitEth: number;
  routeRecommendation: "public_rpc" | "flashbots_protect" | "sequencer_private";
  withinTolerance: boolean;
}

export interface ValidatedExecutionPlan {
  version: "l2-v1";
  network: L2Network;
  steps: Array<{
    stepIndex: number;
    calldata: Hex;
    to: Address;
    value: bigint;
    gasLimit: bigint;
  }>;
  proofs: {
    g1: Hex;
    g2: Hex;
    g3: Hex;
    g4: Hex;
    g5: Hex;
  };
  l1BundleProofs: L1AgentBundle["proofs"];
  metadata: {
    forkBlockNumber?: string;
    simulatedAt: string;
    simulationMode: SimulationMode;
  };
}

export interface ForkContext {
  mode: SimulationMode;
  network: L2Network;
  chainId: number;
  rpcUrl: string;
  forkBlockNumber?: bigint;
  account: Address;
}

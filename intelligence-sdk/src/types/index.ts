import type { ActionSchemaType } from "../schema/action-schema.js";

export type SubsystemId = "nlp" | "groq" | "mkt" | "risk";

export type SubsystemHealthStatus = "healthy" | "degraded" | "offline";

export interface SubsystemStatus {
  id: SubsystemId;
  status: SubsystemHealthStatus;
  latency: {
    p50: number;
    p99: number;
    current: number;
  };
  errorRate: number;
  lastUpdate: Date;
  metrics: {
    requestCount: number;
    errorCount: number;
    avgLatency: number;
  };
}

export interface SubsystemMetrics {
  duration: number;
  status: SubsystemHealthStatus;
  p50?: number;
  p99?: number;
}

export interface LatencyMetrics {
  subsystemId: SubsystemId;
  requestId: string;
  duration: number;
  timestamp: Date;
  status: "success" | "error";
  errorMessage?: string;
  contextSize?: number;
  toolCalls?: number;
  dataSourceCount?: number;
  violationCount?: number;
}

export interface Layer1LogEntry {
  timestamp: Date;
  requestId: string;
  subsystemId: SubsystemId;
  level: "debug" | "info" | "warn" | "error";
  message: string;
  context: {
    userStrategy?: string;
    parsedIntent?: unknown;
    reasoningSteps?: number;
    marketConditions?: unknown;
    riskViolations?: RiskViolation[];
  };
  error?: {
    type: string;
    message: string;
    stack?: string;
  };
  duration: number;
}

export type RiskViolationCode =
  | "SLIPPAGE"
  | "TVL"
  | "AUDIT"
  | "HEALTH_FACTOR"
  | "BALANCE"
  | "MEV"
  | "CONFIDENCE";

export interface RiskViolation {
  code: RiskViolationCode;
  severity: "CRITICAL" | "WARNING";
  actual: number | bigint;
  limit: number | bigint;
  message: string;
  suggestion?: string;
}

export type RiskFlag = {
  code: string;
  message: string;
  severity: "info" | "warn";
};

export interface DeFiAction {
  type: "swap" | "supply" | "borrow" | "repay" | "withdraw" | "bridge" | "custom";
  amount?: number;
  amountInWei?: string;
  from?: string;
  to?: string;
  protocol?: string;
  slippage?: number;
  estimatedOutput?: number;
  chainId?: number;
  metadata?: Record<string, unknown>;
}

export interface ActionPlan {
  version: "plan-v1";
  steps: DeFiAction[];
  summary?: string;
}

export interface ReasoningStep {
  stepIndex: number;
  phase: "reasoning" | "observation" | "conclusion";
  thought?: string;
  toolCall?: { name: string; arguments: Record<string, unknown> };
  observation?: string;
  durationMs: number;
}

export interface ToolCallRecord {
  name: string;
  arguments: Record<string, unknown>;
  result: unknown;
  durationMs: number;
}

export interface MarketContext {
  pair: string;
  consensusPriceUsd: number;
  sources: Array<{
    name: string;
    priceUsd: number;
    stalenessMs: number;
    confidence?: number;
  }>;
  twapUsd?: number;
  poolTvlUsd?: number;
}

export interface Layer1Request {
  userStrategy: string;
  context?: {
    marketConditions?: MarketContext;
    walletAddress?: `0x${string}`;
    balances?: Record<string, bigint>;
    aaveHealthFactor?: bigint;
    priorExecutions?: unknown[];
    userRiskProfile?: RiskProfile;
  };
  timeout?: number;
  confidenceThreshold?: number;
  ideContext?: {
    workspaceRoot?: string;
    activeFile?: string;
    lineRange?: [number, number];
  };
  actorId?: string;
  assetScope?: `0x${string}`[];
  chainId?: number;
}

export interface RiskProfile {
  maxSlippage?: number;
  minTVL?: number;
  healthFactorThreshold?: number;
}

export interface Layer1Response {
  requestId: string;
  actionPlan: DeFiAction[];
  confidence: number;
  riskAssessment: {
    level: "low" | "medium" | "high" | "critical";
    violations: RiskViolation[];
    overridable: boolean;
  };
  reasoning: {
    steps: ReasoningStep[];
    toolCalls: ToolCallRecord[];
    totalDuration: number;
  };
  subsystemMetrics: Record<SubsystemId, SubsystemMetrics>;
  readyForSimulation: boolean;
  errors?: Array<{ code: string; message: string; gate?: string }>;
  agentBundle?: AgentBundle;
  gateHashes?: {
    g1: `0x${string}`;
    g2: `0x${string}`;
    g3: `0x${string}`;
    g4?: `0x${string}`;
    g5: `0x${string}`;
    g6?: `0x${string}`;
  };
}

export interface AgentBundle {
  version: "l1-v1";
  intent: ActionSchemaType;
  plan: ActionPlan;
  proofs: {
    g1: `0x${string}`;
    g2: `0x${string}`;
    g3: `0x${string}`;
    g5: `0x${string}`;
  };
  reasoningTrace?: ReasoningStep[];
  metadata: {
    actorId: string;
    ideSession: string;
    chainId: number;
    timestamp: string;
  };
}

export interface ExecutionPreview {
  title: string;
  steps: string[];
  riskSummary: string;
  confidence: number;
}

export type { ActionSchemaType };

/** Public API contract for the frontend (stable JSON shapes). */

export type StageName = "l1" | "l2" | "l3" | "l4" | "l2-network";

export interface StageStatus {
  ok: boolean;
  detail?: string;
}

export interface AgentRunRequest {
  userStrategy: string;
  confidenceThreshold?: number;
  network?: string;
  chainId?: number;
  txValueUsd?: number;
  dryRun?: boolean;
  forceDeterministic?: boolean;
  /** Stop after this stage (inclusive). Default: full stack through L4. */
  stopAfter?: StageName;
}

export interface AgentRunResponse {
  requestId: string;
  status: "completed" | "failed" | "partial";
  durationMs: number;
  stages: {
    l1: StageStatus;
    l2: StageStatus;
    l3: StageStatus;
    l4: StageStatus;
  };
  artifacts: {
    layer1?: unknown;
    layer2?: unknown;
    layer3?: unknown;
    layer4?: unknown;
  };
  errors: Array<{ stage: StageName; code?: string; message: string }>;
}

export interface StackHealthResponse {
  status: "ok" | "degraded" | "offline";
  gateway: { port: number; version: string };
  backends: Record<string, { ok: boolean; endpoint: string; error?: string }>;
}

export interface ApiErrorBody {
  error: string;
  code?: string;
}

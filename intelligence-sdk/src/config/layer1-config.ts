import type { SubsystemId } from "../types/index.js";

export interface G4FeedConfig {
  sources: ("chainlink" | "pyth" | "uniswap-v3-twap" | "custom")[];
  maxStalenessMs: number;
  transport: "websocket" | "polling";
  cacheTtlMs: number;
}

export interface Layer1GateConfig {
  gate1: {
    model: string;
    maxStrategyLength: number;
    promptInjectionGuard: boolean;
    defaultSlippage: number;
  };
  gate3: {
    maxSteps: number;
    confidenceThreshold: number;
    toolTimeoutMs: number;
    models: {
      reasoning: string;
      fallback: string;
    };
  };
  gate4: G4FeedConfig;
  gate5: {
    slippageMax: number;
    minTvlUsd: number;
    minAudits: number;
    healthFactorMin: number;
    mevToleranceEth: number;
    highValueThresholdUsd: number;
  };
  gate6: {
    bundleVersion: "l1-v1";
    includeReasoningTrace: boolean;
  };
}

export const defaultLayer1Config: Layer1GateConfig = {
  gate1: {
    model: "llama-3.3-70b-versatile",
    maxStrategyLength: 8000,
    promptInjectionGuard: true,
    defaultSlippage: 0.005,
  },
  gate3: {
    maxSteps: 5,
    confidenceThreshold: 0.85,
    toolTimeoutMs: 2000,
    models: {
      reasoning: "llama-3.3-70b-versatile",
      fallback: "llama-3.1-8b-instant",
    },
  },
  gate4: {
    sources: ["pyth", "chainlink", "uniswap-v3-twap"],
    maxStalenessMs: 10_000,
    transport: "polling",
    cacheTtlMs: 1000,
  },
  gate5: {
    slippageMax: 0.005,
    minTvlUsd: 10_000_000,
    minAudits: 2,
    healthFactorMin: 1.5,
    mevToleranceEth: 0.1,
    highValueThresholdUsd: 50_000,
  },
  gate6: {
    bundleVersion: "l1-v1",
    includeReasoningTrace: true,
  },
};

export type ConfidencePreset = "conservative" | "balanced" | "aggressive";

export function confidenceForPreset(preset: ConfidencePreset): number {
  switch (preset) {
    case "conservative":
      return 0.95;
    case "balanced":
      return 0.85;
    case "aggressive":
      return 0.7;
    default:
      return 0.85;
  }
}

export interface LatencyTrackerState {
  samples: number[];
  requestCount: number;
  errorCount: number;
}

export class SubsystemLatencyTracker {
  private readonly bySubsystem: Map<SubsystemId, LatencyTrackerState> = new Map();

  record(id: SubsystemId, durationMs: number, ok: boolean): void {
    const state = this.bySubsystem.get(id) ?? {
      samples: [],
      requestCount: 0,
      errorCount: 0,
    };
    state.requestCount += 1;
    if (!ok) state.errorCount += 1;
    state.samples.push(durationMs);
    if (state.samples.length > 1000) state.samples.splice(0, state.samples.length - 1000);
    this.bySubsystem.set(id, state);
  }

  snapshot(id: SubsystemId, currentMs: number): import("../types/index.js").SubsystemStatus {
    const state = this.bySubsystem.get(id) ?? {
      samples: [],
      requestCount: 0,
      errorCount: 0,
    };
    const sorted = [...state.samples].sort((a, b) => a - b);
    const p = (q: number) => {
      if (sorted.length === 0) return 0;
      const idx = Math.min(sorted.length - 1, Math.floor(q * (sorted.length - 1)));
      return sorted[idx] ?? 0;
    };
    const avg =
      sorted.length === 0 ? 0 : sorted.reduce((a, b) => a + b, 0) / sorted.length;
    const errorRate =
      state.requestCount === 0 ? 0 : (state.errorCount / state.requestCount) * 100;
    let status: import("../types/index.js").SubsystemHealthStatus = "healthy";
    if (errorRate > 5) status = "offline";
    else if (errorRate > 1 || p(0.99) > 500) status = "degraded";

    return {
      id,
      status,
      latency: { p50: p(0.5), p99: p(0.99), current: currentMs },
      errorRate,
      lastUpdate: new Date(),
      metrics: {
        requestCount: state.requestCount,
        errorCount: state.errorCount,
        avgLatency: avg,
      },
    };
  }
}

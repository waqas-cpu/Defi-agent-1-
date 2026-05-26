import { describe, expect, it, vi, beforeEach } from "vitest";
import { keccak256, stringToHex } from "viem";
import type { ActionSchemaType } from "../schema/action-schema.js";
import type { ActionPlan } from "../types/index.js";
import type { G4Snapshot } from "../market/market-intelligence.js";

const mockIntent: ActionSchemaType = {
  version: "action-tree-v1",
  rootActionId: "a1",
  actions: [
    {
      id: "a1",
      type: "swap",
      protocol: "uniswap-v3",
      tokenIn: "ETH",
      tokenOut: "USDC",
      amountIn: "10",
      dependsOn: [],
    },
  ],
  conditions: [{ metric: "price", operator: ">", value: 2500, asset: "ETH" }],
};

const mockPlan: ActionPlan = {
  version: "plan-v1",
  steps: [
    {
      type: "swap",
      from: "ETH",
      to: "USDC",
      amount: 10,
      protocol: "uniswap-v3",
      slippage: 0.004,
      estimatedOutput: 25473.2,
    },
  ],
};

const gate1Hash = keccak256(stringToHex(JSON.stringify(mockIntent)));
const gate3Proof = keccak256(stringToHex("g3-test"));

const mockG1 = vi.hoisted(() =>
  vi.fn(async () => ({
    intent: mockIntent,
    model: "llama-3.3-70b-versatile",
    latencyMs: 12,
    tokenUsage: { prompt: 100, completion: 50 },
    gate1Hash,
  }))
);

const mockG3 = vi.hoisted(() =>
  vi.fn(async () => ({
    actionPlan: mockPlan,
    reasoningTrace: [
      { stepIndex: 1, phase: "conclusion" as const, thought: "Proceed", durationMs: 50 },
    ],
    confidence: 0.92,
    approved: true,
    gate3Proof,
    toolCalls: [],
  }))
);

vi.mock("../gates/g1-nl-ingest.js", () => ({ gate1NlIngest: mockG1 }));
vi.mock("../gates/g3-reason.js", () => ({ gate3Reason: mockG3 }));

import { Layer1Pipeline } from "./layer1-pipeline.js";
import { MarketIntelligenceService } from "../market/market-intelligence.js";

function mockMarket(): MarketIntelligenceService {
  const snap: G4Snapshot = {
    asset: "ETH",
    price: 254_732_000_000n,
    priceUsd: 2547.32,
    source: "aggregated",
    updatedAt: Date.now(),
    freshnessAttestation: "0x1234567890123456789012345678901234567890123456789012345678901234",
    readings: [{ source: "test", priceUsd: 2547.32, updatedAtMs: Date.now() - 10 }],
  };
  return {
    aggregatePrice: vi.fn(async (asset: string) => ({ ...snap, asset })),
    measureStaleness: vi.fn(() => ({ staleMs: 10, withinBudget: true })),
    liquidity: vi.fn(async () => ({ pool: "USDC/ETH", tvlUsd: 245_000_000, depthScore: 0.95 })),
  } as unknown as MarketIntelligenceService;
}

describe("Layer1Pipeline (integration)", () => {
  beforeEach(() => {
    mockG1.mockClear();
    mockG3.mockClear();
    mockG3.mockImplementation(async () => ({
      actionPlan: mockPlan,
      reasoningTrace: [{ stepIndex: 1, phase: "conclusion" as const, thought: "Proceed", durationMs: 50 }],
      confidence: 0.92,
      approved: true,
      gate3Proof,
      toolCalls: [],
    }));
  });

  const pipeline = () =>
    new Layer1Pipeline({ groqApiKey: "test-key", market: mockMarket() });

  it("runs G1 → G2 → G4 → G3 → G5 → G6 and produces agentBundle", async () => {
    const result = await pipeline().process({
      userStrategy: "Swap 10 ETH for USDC if price > $2500",
      confidenceThreshold: 0.85,
    });

    expect(mockG1).toHaveBeenCalledOnce();
    expect(mockG3).toHaveBeenCalledOnce();
    expect(result.readyForSimulation).toBe(true);
    expect(result.agentBundle?.version).toBe("l1-v1");
    expect(result.gateHashes?.g4).toMatch(/^0x[a-fA-F0-9]{64}$/);
    expect(result.gateHashes?.g6).toMatch(/^0x[a-fA-F0-9]{64}$/);
    expect(result.confidence).toBeGreaterThanOrEqual(0.85);
    expect(result.riskAssessment.level).toBe("low");
  });

  it("blocks when reasoner confidence is low", async () => {
    mockG3.mockResolvedValueOnce({
      actionPlan: mockPlan,
      reasoningTrace: [],
      confidence: 0.72,
      approved: false,
      gate3Proof,
      toolCalls: [],
    });

    const result = await pipeline().process({
      userStrategy: "Swap 10 ETH for USDC if price > $2500",
      confidenceThreshold: 0.85,
    });

    expect(result.readyForSimulation).toBe(false);
    expect(result.errors?.some((e) => e.code === "G3-LOW-CONFIDENCE")).toBe(true);
  });

  it("blocks when risk gate fails on slippage", async () => {
    mockG3.mockResolvedValueOnce({
      actionPlan: {
        version: "plan-v1",
        steps: [{ type: "swap", protocol: "uniswap-v3", slippage: 0.02 }],
      },
      reasoningTrace: [],
      confidence: 0.95,
      approved: true,
      gate3Proof,
      toolCalls: [],
    });

    const result = await pipeline().process({
      userStrategy: "Swap 10 ETH for USDC",
      confidenceThreshold: 0.85,
    });

    expect(result.readyForSimulation).toBe(false);
    expect(result.riskAssessment.violations.some((v) => v.code === "SLIPPAGE")).toBe(true);
    expect(result.errors?.some((e) => e.code === "G5-BLOCK")).toBe(true);
  });
});

describe("MarketIntelligenceService (G4 live)", () => {
  it("fetches ETH price from Pyth v2", async () => {
    const mkt = new MarketIntelligenceService({
      sources: ["pyth"],
      maxStalenessMs: 60_000,
      transport: "polling",
      cacheTtlMs: 0,
    });
    const snap = await mkt.aggregatePrice("ETH");
    expect(snap.priceUsd).toBeGreaterThan(100);
    expect(snap.readings.some((r) => r.source === "pyth")).toBe(true);
  }, 20_000);
});

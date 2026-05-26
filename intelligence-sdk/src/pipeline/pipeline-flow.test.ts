import { describe, expect, it, vi, beforeEach } from "vitest";
import { keccak256, stringToHex } from "viem";
import type { ActionSchemaType } from "../schema/action-schema.js";
import type { ActionPlan } from "../types/index.js";
import type { G4Snapshot } from "../market/market-intelligence.js";
import { Layer1GateError } from "../errors/gate-errors.js";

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
  conditions: [],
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
    },
  ],
};

const gate1Hash = keccak256(stringToHex("g1-flow"));
const gate2Attestation = keccak256(stringToHex("g2-flow"));
const gate3Proof = keccak256(stringToHex("g3-flow"));
const gate4Attestation = keccak256(stringToHex("g4-flow"));
const riskSeal = keccak256(stringToHex("g5-flow"));

const callOrder: string[] = [];

const mockG1 = vi.hoisted(() =>
  vi.fn(async () => {
    callOrder.push("G1");
    return {
      intent: mockIntent,
      model: "test",
      latencyMs: 1,
      tokenUsage: { prompt: 1, completion: 1 },
      gate1Hash,
    };
  })
);

const mockG4 = vi.hoisted(() =>
  vi.fn(async () => {
    callOrder.push("G4");
    const snap: G4Snapshot = {
      asset: "ETH",
      price: 2500n,
      priceUsd: 2500,
      source: "aggregated",
      updatedAt: Date.now(),
      freshnessAttestation: gate4Attestation,
      readings: [{ source: "test", priceUsd: 2500, updatedAtMs: Date.now() - 5 }],
    };
    return {
      snapshots: [snap],
      gate4Attestation,
      worstStaleMs: 5,
      allWithinBudget: true,
    };
  })
);

const mockG3 = vi.hoisted(() =>
  vi.fn(async () => {
    callOrder.push("G3");
    return {
      actionPlan: mockPlan,
      reasoningTrace: [],
      confidence: 0.92,
      approved: true,
      gate3Proof,
      toolCalls: [],
    };
  })
);

vi.mock("../gates/g1-nl-ingest.js", () => ({ gate1NlIngest: mockG1 }));
vi.mock("../gates/g4-market-gate.js", () => ({ gate4MarketFeeds: mockG4 }));
vi.mock("../gates/g3-reason.js", () => ({ gate3Reason: mockG3 }));

import { Layer1Pipeline } from "./layer1-pipeline.js";
import { processLayer1 } from "../index.js";
import { gate2IntentValidate } from "../gates/g2-intent-validate.js";

describe("Layer1 pipeline gate order", () => {
  beforeEach(() => {
    callOrder.length = 0;
    mockG4.mockImplementation(async () => {
      callOrder.push("G4");
      return {
        snapshots: [
          {
            asset: "ETH",
            price: 2500n,
            priceUsd: 2500,
            source: "aggregated",
            updatedAt: Date.now(),
            freshnessAttestation: gate4Attestation,
            readings: [{ source: "test", priceUsd: 2500, updatedAtMs: Date.now() - 5 }],
          },
        ],
        gate4Attestation,
        worstStaleMs: 5,
        allWithinBudget: true,
      };
    });
  });

  it("executes G1 → G4 → G3 in order (G2 sync between G1 and G4)", async () => {
    const pipeline = new Layer1Pipeline({ groqApiKey: "k" });
    await pipeline.process({ userStrategy: "Swap ETH" });
    expect(callOrder).toEqual(["G1", "G4", "G3"]);
  });

  it("includes all gate hashes and matching bundle proofs on success", async () => {
    const pipeline = new Layer1Pipeline({ groqApiKey: "k" });
    const result = await pipeline.process({
      userStrategy: "Swap 10 ETH for USDC",
      actorId: "trader-1",
      chainId: 42161,
    });

    expect(result.readyForSimulation).toBe(true);
    expect(result.gateHashes?.g1).toBe(gate1Hash);
    expect(result.gateHashes?.g4).toBe(gate4Attestation);
    expect(result.gateHashes?.g6).toMatch(/^0x[a-fA-F0-9]{64}$/);
    expect(result.agentBundle?.proofs.g1).toBe(gate1Hash);
    expect(result.agentBundle?.proofs.g3).toBe(gate3Proof);
    expect(result.agentBundle?.metadata.actorId).toBe("trader-1");
    expect(result.agentBundle?.metadata.chainId).toBe(42161);
  });

  it("records metrics for all four subsystems", async () => {
    const pipeline = new Layer1Pipeline({ groqApiKey: "k" });
    const result = await pipeline.process({ userStrategy: "Swap ETH" });
    expect(result.subsystemMetrics.nlp.status).toBe("healthy");
    expect(result.subsystemMetrics.mkt.status).toBe("healthy");
    expect(result.subsystemMetrics.groq.status).toBe("healthy");
    expect(result.subsystemMetrics.risk.status).toBe("healthy");
  });

  it("reduces confidence when G4 staleness exceeds budget", async () => {
    mockG4.mockResolvedValueOnce({
      snapshots: [],
      gate4Attestation,
      worstStaleMs: 30_000,
      allWithinBudget: false,
    });
    mockG3.mockResolvedValueOnce({
      actionPlan: mockPlan,
      reasoningTrace: [],
      confidence: 0.9,
      approved: true,
      gate3Proof,
      toolCalls: [],
    });

    const pipeline = new Layer1Pipeline({ groqApiKey: "k" });
    const result = await pipeline.process({
      userStrategy: "Swap ETH",
      confidenceThreshold: 0.86,
    });
    expect(result.confidence).toBeCloseTo(0.81, 2);
    expect(result.readyForSimulation).toBe(false);
  });

  it("marks mkt subsystem degraded when G4 is stale", async () => {
    mockG4.mockResolvedValueOnce({
      snapshots: [],
      gate4Attestation,
      worstStaleMs: 30_000,
      allWithinBudget: false,
    });

    const pipeline = new Layer1Pipeline({ groqApiKey: "k" });
    const result = await pipeline.process({ userStrategy: "Swap ETH" });
    expect(result.subsystemMetrics.mkt.status).toBe("degraded");
  });

  it("returns structured error when G1 throws", async () => {
    mockG1.mockRejectedValueOnce(new Layer1GateError("G1", "G1-003", "schema fail"));
    const pipeline = new Layer1Pipeline({ groqApiKey: "k" });
    const result = await pipeline.process({ userStrategy: "bad" });
    expect(result.readyForSimulation).toBe(false);
    expect(result.errors?.[0]?.code).toBe("G1-003");
    expect(result.confidence).toBe(0);
  });

  it("processLayer1 helper runs the same pipeline", async () => {
    const result = await processLayer1({ groqApiKey: "k" }, { userStrategy: "Swap ETH" });
    expect(result.requestId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    );
  });
});

describe("G2 in pipeline path", () => {
  it("produces stable attestation from intent", () => {
    const g2a = gate2IntentValidate({ intent: mockIntent, gate1Hash });
    const g2b = gate2IntentValidate({ intent: mockIntent, gate1Hash });
    expect(g2a.gate2Attestation).toBe(g2b.gate2Attestation);
    expect(g2a.gate2Attestation).toMatch(/^0x[a-fA-F0-9]{64}$/);
  });
});

describe("G5 blocks pipeline without G6 bundle", () => {
  beforeEach(() => {
    callOrder.length = 0;
  });

  it("no agentBundle when health factor fails", async () => {
    mockG3.mockResolvedValueOnce({
      actionPlan: mockPlan,
      reasoningTrace: [],
      confidence: 0.95,
      approved: true,
      gate3Proof,
      toolCalls: [],
    });

    const pipeline = new Layer1Pipeline({ groqApiKey: "k" });
    const result = await pipeline.process({
      userStrategy: "Borrow on Aave",
      context: { aaveHealthFactor: BigInt(Math.floor(1.2 * 1e18)) },
    });

    expect(result.readyForSimulation).toBe(false);
    expect(result.agentBundle).toBeUndefined();
    expect(result.riskAssessment.violations.some((v) => v.code === "HEALTH_FACTOR")).toBe(true);
  });
});

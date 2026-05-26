import { describe, expect, it } from "vitest";
import { Layer2Pipeline } from "./layer2-pipeline.js";
import type { L1AgentBundle } from "../types/index.js";

const sampleBundle: L1AgentBundle = {
  version: "l1-v1",
  intent: {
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
  },
  plan: {
    version: "plan-v1",
    steps: [
      {
        type: "swap",
        from: "ETH",
        to: "USDC",
        amount: 10,
        protocol: "uniswap-v3",
        slippage: 0.004,
        estimatedOutput: 25_000,
      },
    ],
  },
  proofs: {
    g1: "0x1111111111111111111111111111111111111111111111111111111111111111",
    g2: "0x2222222222222222222222222222222222222222222222222222222222222222",
    g3: "0x3333333333333333333333333333333333333333333333333333333333333333",
    g5: "0x5555555555555555555555555555555555555555555555555555555555555555",
  },
  metadata: {
    actorId: "test",
    ideSession: "sess",
    chainId: 421614,
    timestamp: new Date().toISOString(),
  },
};

describe("Layer2Pipeline (deterministic)", () => {
  it("runs G1→G6 and produces validated execution plan", async () => {
    const pipeline = new Layer2Pipeline();
    const result = await pipeline.simulate({
      agentBundle: sampleBundle,
      network: "arbitrum_sepolia",
      forceMode: "deterministic",
    });

    expect(result.readyForSigning).toBe(true);
    expect(result.validatedPlan?.version).toBe("l2-v1");
    expect(result.gateHashes.g6).toMatch(/^0x[a-fA-F0-9]{64}$/);
    expect(result.traceResults.every((t) => t.success)).toBe(true);
    expect(result.gasEstimate.withinBudget).toBe(true);
    expect(result.mevReport.withinTolerance).toBe(true);
  });

  it("blocks when gas budget is too low", async () => {
    const pipeline = new Layer2Pipeline();
    const result = await pipeline.simulate({
      agentBundle: sampleBundle,
      network: "arbitrum_sepolia",
      forceMode: "deterministic",
      gasBudgetWei: 1n,
    });

    expect(result.readyForSigning).toBe(false);
    expect(result.errors?.some((e) => e.code === "G3-GAS")).toBe(true);
  });

  it("blocks on high slippage MEV exposure", async () => {
    const bundle = {
      ...sampleBundle,
      plan: {
        version: "plan-v1" as const,
        steps: [
          {
            type: "swap" as const,
            from: "ETH",
            to: "USDC",
            amount: 500,
            protocol: "uniswap-v3",
            slippage: 0.05,
          },
        ],
      },
    };
    const pipeline = new Layer2Pipeline();
    const result = await pipeline.simulate({
      agentBundle: bundle,
      network: "arbitrum_sepolia",
      forceMode: "deterministic",
      mevToleranceEth: 0.01,
    });

    expect(result.readyForSigning).toBe(false);
    expect(result.errors?.some((e) => e.code === "G4-MEV")).toBe(true);
  });
});

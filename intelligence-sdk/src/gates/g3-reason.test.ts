import { describe, expect, it, vi } from "vitest";
import Groq from "groq-sdk";
import { gate3Reason, normalizeGroqFinalPayload } from "./g3-reason.js";
import { defaultLayer1Config } from "../config/layer1-config.js";
import { actionTreeSchema } from "../schema/action-schema.js";
import { hashJsonPayload } from "../crypto/hash.js";
import { Layer1GateError } from "../errors/gate-errors.js";
import type { MarketIntelligenceService } from "../market/market-intelligence.js";

const intent = actionTreeSchema.parse({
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
});

function mockMarket(): MarketIntelligenceService {
  return {
    aggregatePrice: vi.fn(async () => ({
      asset: "ETH",
      price: 2500n,
      priceUsd: 2500,
      source: "test",
      updatedAt: Date.now(),
      freshnessAttestation: "0x" + "a".repeat(64),
      readings: [{ source: "test", priceUsd: 2500, updatedAtMs: Date.now() }],
    })),
    liquidity: vi.fn(async () => ({ pool: "ETH/USDC", tvlUsd: 100_000_000, depthScore: 0.9 })),
    measureStaleness: vi.fn(() => ({ staleMs: 0, withinBudget: true })),
  } as unknown as MarketIntelligenceService;
}

describe("normalizeGroqFinalPayload", () => {
  it("replaces string steps with intent-derived plan objects", () => {
    const out = normalizeGroqFinalPayload(
      {
        confidence: 0.9,
        actionPlan: {
          version: "plan-v1",
          steps: ["swap ETH to USDC", "approve router"],
        },
      },
      intent
    ) as { actionPlan: { steps: { type: string; from?: string }[] } };

    expect(out.actionPlan.steps).toHaveLength(1);
    expect(out.actionPlan.steps[0]?.type).toBe("swap");
    expect(out.actionPlan.steps[0]?.from).toBe("ETH");
  });
});

describe("G3 reasoner", () => {
  it("completes after tool round with final JSON plan", async () => {
    const create = vi
      .fn()
      .mockResolvedValueOnce({
        choices: [
          {
            message: {
              content: null,
              tool_calls: [
                {
                  id: "tc1",
                  type: "function",
                  function: { name: "fetch_price", arguments: '{"asset":"ETH"}' },
                },
              ],
            },
          },
        ],
      })
      .mockResolvedValueOnce({
        choices: [
          {
            message: {
              content: JSON.stringify({
                confidence: 0.9,
                actionPlan: {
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
                },
                reasoningSummary: "Price OK",
              }),
            },
          },
        ],
      });

    const groq = { chat: { completions: { create } } } as unknown as Groq;
    const out = await gate3Reason(
      groq,
      { ...defaultLayer1Config.gate3, toolTimeoutMs: 5000 },
      mockMarket(),
      {
        validatedIntent: intent,
        gate2Attestation: hashJsonPayload({ g2: true }),
        confidenceThreshold: 0.85,
      }
    );

    expect(create).toHaveBeenCalledTimes(2);
    expect(out.approved).toBe(true);
    expect(out.confidence).toBe(0.9);
    expect(out.toolCalls.some((t) => t.name === "fetch_price")).toBe(true);
    expect(out.actionPlan.steps).toHaveLength(1);
  });

  it("throws when ReAct exceeds max steps", async () => {
    const create = vi.fn().mockResolvedValue({
      choices: [
        {
          message: {
            content: null,
            tool_calls: [
              {
                id: "tc",
                type: "function",
                function: { name: "fetch_price", arguments: '{"asset":"ETH"}' },
              },
            ],
          },
        },
      ],
    });
    const groq = { chat: { completions: { create } } } as unknown as Groq;

    await expect(
      gate3Reason(
        groq,
        { ...defaultLayer1Config.gate3, maxSteps: 2 },
        mockMarket(),
        { validatedIntent: intent, gate2Attestation: "0x" + "b".repeat(64) }
      )
    ).rejects.toBeInstanceOf(Layer1GateError);
  });
});

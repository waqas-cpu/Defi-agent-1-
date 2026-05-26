import { describe, expect, it } from "vitest";
import { keccak256, stringToHex } from "viem";
import { gate2IntentValidate } from "./g2-intent-validate.js";
import { gate6Orchestrate } from "./g6-orchestrate.js";
import { actionTreeSchema } from "../schema/action-schema.js";
import { hashJsonPayload } from "../crypto/hash.js";
import type { ActionPlan } from "../types/index.js";

const intent = actionTreeSchema.parse({
  version: "action-tree-v1",
  rootActionId: "a1",
  actions: [
    {
      id: "a1",
      type: "swap",
      protocol: "unknown-dex",
      tokenIn: "ETH",
      amountIn: "1",
      dependsOn: [],
    },
  ],
  conditions: [],
});

describe("G2 intent validation", () => {
  it("flags unknown protocol without failing parse", () => {
    const g1Hash = hashJsonPayload(intent);
    const out = gate2IntentValidate({ intent, gate1Hash: g1Hash });
    expect(out.parseRiskFlags.some((f) => f.code === "unknown-protocol")).toBe(true);
    expect(out.gate2Attestation).toMatch(/^0x[a-fA-F0-9]{64}$/);
  });

  it("rejects missing dependency ids", () => {
    const bad = actionTreeSchema.parse({
      version: "action-tree-v1",
      rootActionId: "a1",
      actions: [
        {
          id: "a1",
          type: "swap",
          protocol: "uniswap-v3",
          tokenIn: "ETH",
          amountIn: "1",
          dependsOn: ["missing"],
        },
      ],
      conditions: [],
    });
    expect(() => gate2IntentValidate({ intent: bad, gate1Hash: "0x" + "0".repeat(64) })).toThrow(
      /dependency/
    );
  });
});

describe("G6 orchestration", () => {
  const plan: ActionPlan = {
    version: "plan-v1",
    steps: [{ type: "swap", from: "ETH", to: "USDC", amount: 10, protocol: "uniswap-v3" }],
  };

  it("builds l1-v1 bundle with proof chain", () => {
    const g1 = keccak256(stringToHex("g1"));
    const g2 = keccak256(stringToHex("g2"));
    const g3 = keccak256(stringToHex("g3"));
    const g5 = keccak256(stringToHex("g5"));

    const out = gate6Orchestrate({
      gate1Hash: g1,
      gate2Attestation: g2,
      gate3Proof: g3,
      riskSeal: g5,
      actionPlan: plan,
      reasoningTrace: [{ stepIndex: 1, phase: "conclusion", thought: "ok", durationMs: 1 }],
      intent,
      actorId: "user-1",
      ideSession: "sess-1",
      chainId: 1,
      includeReasoningTrace: true,
      confidence: 0.91,
    });

    expect(out.agentBundle.version).toBe("l1-v1");
    expect(out.agentBundle.proofs).toEqual({ g1, g2, g3, g5 });
    expect(out.agentBundle.reasoningTrace).toHaveLength(1);
    expect(out.executionPreview.steps).toHaveLength(1);
    expect(out.bundleHash).toMatch(/^0x[a-fA-F0-9]{64}$/);
  });

  it("omits reasoning trace when disabled", () => {
    const out = gate6Orchestrate({
      gate1Hash: "0x" + "1".repeat(64),
      gate2Attestation: "0x" + "2".repeat(64),
      gate3Proof: "0x" + "3".repeat(64),
      riskSeal: "0x" + "5".repeat(64),
      actionPlan: plan,
      reasoningTrace: [],
      intent,
      actorId: "a",
      ideSession: "s",
      chainId: 42161,
      includeReasoningTrace: false,
      confidence: 0.9,
    });
    expect(out.agentBundle.reasoningTrace).toBeUndefined();
    expect(out.agentBundle.metadata.chainId).toBe(42161);
  });
});

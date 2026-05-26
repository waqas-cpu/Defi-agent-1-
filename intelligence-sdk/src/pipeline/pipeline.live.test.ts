import { describe, expect, it } from "vitest";
import { Layer1Pipeline } from "./layer1-pipeline.js";

const hasGroq = Boolean(process.env.GROQ_API_KEY?.trim());

describe.skipIf(!hasGroq)("Layer1Pipeline (live Groq + Pyth)", () => {
  it("runs full G1→G6 pipeline end-to-end", async () => {
    const pipeline = new Layer1Pipeline({ groqApiKey: process.env.GROQ_API_KEY! });
    const result = await pipeline.process({
      userStrategy: "Swap 1 ETH for USDC if ETH price is above 2000 USD",
      confidenceThreshold: 0.85,
      context: {
        userRiskProfile: { maxSlippage: 0.005, minTVL: 10_000_000 },
      },
    });

    expect(result.requestId).toBeTruthy();
    expect(result.gateHashes?.g1).toMatch(/^0x[a-fA-F0-9]{64}$/);
    expect(result.gateHashes?.g4).toMatch(/^0x[a-fA-F0-9]{64}$/);
    expect(result.subsystemMetrics.nlp.duration).toBeGreaterThanOrEqual(0);
    expect(result.subsystemMetrics.mkt.duration).toBeGreaterThanOrEqual(0);

    if (result.readyForSimulation) {
      expect(result.agentBundle?.version).toBe("l1-v1");
      expect(result.agentBundle?.plan.steps.length).toBeGreaterThan(0);
    } else {
      expect(result.errors?.length).toBeGreaterThan(0);
    }
  }, 120_000);
});

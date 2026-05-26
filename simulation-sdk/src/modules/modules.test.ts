import { describe, expect, it } from "vitest";
import { ForkStateManager } from "./fork-state-manager.js";
import { TraceAnalyzer } from "./trace-analyzer.js";
import { GasOracle } from "./gas-oracle.js";
import { MevScanner } from "./mev-scanner.js";
import { defaultLayer2Config } from "../config/layer2-config.js";
import type { ForkContext } from "../types/index.js";

const ctx: ForkContext = {
  mode: "deterministic",
  network: "arbitrum_sepolia",
  chainId: 421614,
  rpcUrl: "deterministic://local",
  account: "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266",
};

describe("ForkStateManager", () => {
  it("sets up deterministic fork context", async () => {
    const out = await new ForkStateManager(defaultLayer2Config.gate1).setup({
      chainId: 421614,
      forceMode: "deterministic",
    });
    expect(out.context.mode).toBe("deterministic");
    expect(out.gate1Hash).toMatch(/^0x[a-fA-F0-9]{64}$/);
  });
});

describe("TraceAnalyzer", () => {
  it("simulates swap steps in deterministic mode", async () => {
    const out = await new TraceAnalyzer(defaultLayer2Config.gate2).simulate({
      context: ctx,
      client: null,
      steps: [
        { type: "swap", from: "ETH", to: "USDC", amount: 1, protocol: "uniswap-v3", slippage: 0.004 },
      ],
    });
    expect(out.allSucceeded).toBe(true);
    expect(out.results[0]?.gasUsed).toBeGreaterThan(0n);
  });
});

describe("GasOracle", () => {
  it("estimates total wei cost", () => {
    const out = new GasOracle(defaultLayer2Config.gate3).estimate({
      traces: [{ stepIndex: 0, stepType: "swap", success: true, gasUsed: 200_000n }],
      encodedTxs: [{ to: "0x68b3465833fb72A70ecDF485E0e4C7bD8665Fc45", data: "0x" + "ab".repeat(100), value: 0n }],
    });
    expect(out.estimate.totalWei).toBeGreaterThan(0n);
  });
});

describe("MevScanner", () => {
  it("flags high sandwich risk on large slippage", () => {
    const out = new MevScanner(defaultLayer2Config.gate4).scan({
      steps: [{ type: "swap", amount: 100, slippage: 0.03 }],
      traces: [{ stepIndex: 0, stepType: "swap", success: true }],
      mevToleranceEth: 0.05,
    });
    expect(["medium", "high"]).toContain(out.report.sandwichRisk);
  });
});

import { describe, expect, it } from "vitest";
import { defaultL2NetworkConfig } from "../config/l2-network-config.js";
import { runEnvGate } from "./g0-env.js";
import { runZkSyncGate } from "./g1-zksync.js";
import { runArbitrumGate } from "./g2-arbitrum.js";
import { runBridgeGate } from "./g4-bridge.js";

describe("L2 network gates", () => {
  it("G00 passes in development without strict RPC env", () => {
    const g = runEnvGate({ ...defaultL2NetworkConfig, gate0: { strictEnv: false } });
    expect(g.gateId).toBe("L2-NET-GATE-00");
    expect(g.passed).toBe(true);
  });

  it("G01 skips when Arbitrum is resolved", () => {
    const g = runZkSyncGate(
      defaultL2NetworkConfig,
      { targetChain: "arbitrum", intent: "swap", protocol: "gmx" },
      "arbitrum",
      true
    );
    expect(g.passed).toBe(true);
    expect(g.metadata?.skipped).toBe(true);
  });

  it("G02 enforces withdrawal SLA for native bridge + fast liquidity", () => {
    const g = runArbitrumGate(
      defaultL2NetworkConfig,
      {
        targetChain: "arbitrum",
        intent: "withdraw_l1",
        bridge: { type: "native" },
        slaFastLiquidity: true,
        dryRun: false,
      },
      "arbitrum",
      false
    );
    expect(g.passed).toBe(false);
    expect(g.violations.some((v) => v.includes("ARB_WITHDRAWAL_SLA"))).toBe(true);
  });

  it("G04 CCIP fails without LINK_TOKEN_ADDRESS when gates not relaxed", () => {
    const prev = process.env.LINK_TOKEN_ADDRESS;
    delete process.env.LINK_TOKEN_ADDRESS;
    const g = runBridgeGate(
      defaultL2NetworkConfig,
      {
        targetChain: "arbitrum",
        intent: "bridge",
        bridge: {
          type: "ccip",
          recipient: "0x0000000000000000000000000000000000000002",
        },
        dryRun: false,
      },
      false
    );
    expect(g.passed).toBe(false);
    expect(g.violations.some((v) => v.includes("CCIP_FEE_TOKEN"))).toBe(true);
    if (prev) process.env.LINK_TOKEN_ADDRESS = prev;
  });
});

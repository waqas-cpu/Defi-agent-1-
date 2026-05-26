import { describe, expect, it } from "vitest";
import { createArbitrumTransport } from "./arbitrum-execution.js";
import {
  encodeCcipReceiver,
  selectBridgeRouter,
  validateBridgeGate,
} from "./ccip-bridge.js";
import { getPaymasterParams, validateZkSyncExecution } from "./zksync-execution.js";
import { defaultL2NetworkConfig } from "../config/l2-network-config.js";

describe("L2 network modules", () => {
  it("creates arbitrum fallback transport", () => {
    const t = createArbitrumTransport();
    expect(t).toBeDefined();
  });

  it("selects across for fast liquidity", () => {
    expect(selectBridgeRouter({ intent: "bridge", slaFastLiquidity: true })).toBe("across");
  });

  it("selects cctp for USDC bridge intent", () => {
    expect(
      selectBridgeRouter({
        intent: "bridge",
        token: "0x0000000000000000000000000000000000000001",
      })
    ).toBe("cctp");
  });

  it("requires paymaster when gas abstraction enabled", () => {
    const r = validateZkSyncExecution(defaultL2NetworkConfig.gate1, "zksync_sepolia", {
      requiresGasAbstraction: true,
      dryRun: false,
    });
    expect(r.paymasterValid).toBe(false);
    expect(r.violations.some((v) => v.includes("ZK_AA_PAYMASTER"))).toBe(true);
  });

  it("exposes native zkSync paymaster params", () => {
    const pm = getPaymasterParams("0x0000000000000000000000000000000000000001");
    expect(pm.paymaster).toMatch(/^0x/);
    expect(pm.paymasterInput).toBe("0x");
  });

  it("encodes CCIP receiver ABI", () => {
    const enc = encodeCcipReceiver("0x00000000000000000000000000000000000000ab");
    expect(enc.length).toBe(66);
  });

  it("bridge matrix blocks native + fast SLA", () => {
    const r = validateBridgeGate(defaultL2NetworkConfig.gate4, {
      intent: "bridge",
      bridgeType: "native",
      slaFastLiquidity: true,
    });
    expect(r.violations.some((v) => v.includes("BRIDGE_MATRIX"))).toBe(true);
  });
});

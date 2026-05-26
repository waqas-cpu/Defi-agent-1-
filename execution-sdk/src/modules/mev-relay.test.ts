import { describe, expect, it } from "vitest";
import { selectMevRoute } from "./mev-relay.js";

describe("MEV relay", () => {
  it("forces private route on high sandwich risk", () => {
    const r = selectMevRoute({
      network: "arbitrum_sepolia",
      stepIndex: 0,
      sandwichRisk: "high",
      mevToleranceEth: 0.05,
      attackerProfitEth: 0.2,
    });
    expect(r.privateRequired).toBe(true);
    expect(r.route).not.toBe("public_rpc");
  });
});

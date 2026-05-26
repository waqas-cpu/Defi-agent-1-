import { describe, expect, it, afterEach } from "vitest";
import { L2NetworkPipeline } from "../pipeline/l2-network-pipeline.js";

describe("L2NetworkPipeline production", () => {
  const saved: Record<string, string | undefined> = {};

  afterEach(() => {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  function save(keys: string[]) {
    for (const k of keys) saved[k] = process.env[k];
  }

  it("rejects live production without full env unless ALLOW_INSECURE", async () => {
    save([
      "L2_NETWORK_ENV",
      "L2_NETWORK_LIVE",
      "L2_NETWORK_ALLOW_INSECURE",
      "ZKSYNC_RPC_URL",
      "ARB_SEQ_URL",
      "ARB_RPC_URL",
      "PAYMASTER_ADDR",
      "LINK_TOKEN_ADDRESS",
      "ETH_USD_PRICE",
    ]);
    process.env.L2_NETWORK_ENV = "production";
    process.env.L2_NETWORK_LIVE = "true";
    delete process.env.L2_NETWORK_ALLOW_INSECURE;
    delete process.env.ZKSYNC_RPC_URL;

    const res = await new L2NetworkPipeline().plan({
      targetChain: "zksync",
      intent: "execute",
      dryRun: false,
    });

    expect(res.overallPassed).toBe(false);
    expect(res.live).toBe(true);
    expect(res.errors?.[0]?.message).toMatch(/ZKSYNC_RPC_URL/);
  });

  it("returns subsystemMetrics on successful plan", async () => {
    save(["L2_NETWORK_ENV", "L2_NETWORK_LIVE"]);
    process.env.L2_NETWORK_ENV = "development";
    delete process.env.L2_NETWORK_LIVE;

    const res = await new L2NetworkPipeline().plan({
      targetChain: "zksync",
      intent: "execute",
      dryRun: true,
    });

    expect(res.subsystemMetrics?.zksync.status).toBeDefined();
    expect(res.subsystemMetrics?.sequencer.durationMs).toBeGreaterThanOrEqual(0);
  });
});

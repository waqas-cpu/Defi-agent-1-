import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { MarketIntelligenceService } from "./market-intelligence.js";

describe("MarketIntelligenceService (unit)", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          parsed: [
            {
              id: "eth",
              price: { price: "250000000000", expo: -8, conf: "100", publish_time: 1_700_000_000 },
            },
          ],
        }),
      }))
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("aggregates Pyth price into snapshot", async () => {
    const mkt = new MarketIntelligenceService({
      sources: ["pyth"],
      maxStalenessMs: 60_000,
      transport: "polling",
      cacheTtlMs: 0,
    });
    const snap = await mkt.aggregatePrice("ETH");
    expect(snap.priceUsd).toBeGreaterThan(1000);
    expect(snap.freshnessAttestation).toMatch(/^0x[a-fA-F0-9]{64}$/);
  });

  it("uses cache within TTL", async () => {
    const mkt = new MarketIntelligenceService({
      sources: ["pyth"],
      maxStalenessMs: 60_000,
      transport: "polling",
      cacheTtlMs: 60_000,
    });
    await mkt.aggregatePrice("ETH");
    await mkt.aggregatePrice("ETH");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("measureStaleness flags old readings", () => {
    const mkt = new MarketIntelligenceService({
      sources: ["pyth"],
      maxStalenessMs: 100,
      transport: "polling",
      cacheTtlMs: 0,
    });
    const snap = {
      asset: "ETH",
      price: 1n,
      priceUsd: 1,
      source: "test",
      updatedAt: Date.now(),
      freshnessAttestation: "0x" + "c".repeat(64),
      readings: [{ source: "test", priceUsd: 1, updatedAtMs: Date.now() - 5000 }],
    };
    const s = mkt.measureStaleness(snap);
    expect(s.withinBudget).toBe(false);
    expect(s.staleMs).toBeGreaterThan(100);
  });

  it("liquidity tool returns TVL for known pool", async () => {
    const mkt = new MarketIntelligenceService({
      sources: ["pyth"],
      maxStalenessMs: 60_000,
      transport: "polling",
      cacheTtlMs: 0,
    });
    const liq = await mkt.liquidity("USDC/ETH");
    expect(liq.tvlUsd).toBeGreaterThan(1_000_000);
  });
});

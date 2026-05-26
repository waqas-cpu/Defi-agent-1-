import type { G4Snapshot, MarketIntelligenceService } from "./market-intelligence.js";

const ETH_SNAPSHOT: G4Snapshot = {
  asset: "ETH",
  price: 300_000_000_000n,
  priceUsd: 3000,
  source: "dev-stub",
  updatedAt: Date.now(),
  freshnessAttestation: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  readings: [{ source: "dev-stub", priceUsd: 3000, updatedAtMs: Date.now() - 5 }],
};

/** Deterministic G4/market for dev proxy and E2E (no external feeds). */
export function createDevMarketStub(): MarketIntelligenceService {
  const priceUsd = Number(process.env.ETH_USD_PRICE ?? 3000);
  const base: G4Snapshot = {
    ...ETH_SNAPSHOT,
    priceUsd,
    price: BigInt(Math.round(priceUsd * 1e8)),
    readings: [{ source: "dev-stub", priceUsd, updatedAtMs: Date.now() - 5 }],
  };

  const stub = {
    resolvePythFeedId: () => undefined,
    async aggregatePrice(asset: string) {
      return { ...base, asset };
    },
    async getSnapshots(assets: string[]) {
      return Promise.all(assets.map((a) => stub.aggregatePrice(a)));
    },
    measureStaleness() {
      return { staleMs: 5, withinBudget: true };
    },
    async checkFreshness() {},
    maxStalenessMs() {
      return 5;
    },
    async liquidity(pool: string) {
      return { pool, tvlUsd: 50_000_000, depthScore: 0.95 };
    },
  };
  return stub as unknown as MarketIntelligenceService;
}

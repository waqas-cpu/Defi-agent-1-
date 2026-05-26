import { hashJsonPayload } from "../crypto/hash.js";
import type { Layer1GateConfig } from "../config/layer1-config.js";
import type { MarketIntelligenceService, G4Snapshot } from "../market/market-intelligence.js";
import type { StructuredLogger } from "../logging/structured-logger.js";
import { Layer1GateError } from "../errors/gate-errors.js";

export interface G4MarketInput {
  assets: string[];
}

export interface G4MarketOutput {
  snapshots: G4Snapshot[];
  gate4Attestation: `0x${string}`;
  worstStaleMs: number;
  allWithinBudget: boolean;
}

export async function gate4MarketFeeds(
  market: MarketIntelligenceService,
  config: Layer1GateConfig["gate4"],
  input: G4MarketInput,
  logger?: StructuredLogger,
  requestId = "req"
): Promise<G4MarketOutput> {
  const log = logger?.child(requestId, "mkt");
  const unique = [...new Set(input.assets.map((a) => a.toUpperCase()))];

  let snapshots: G4Snapshot[];
  try {
    snapshots = await Promise.all(unique.map((asset) => market.aggregatePrice(asset)));
  } catch (e) {
    log?.error("G4 aggregate failed", e, { marketConditions: { assets: unique } });
    throw new Layer1GateError("G4", "G4-STALE", "No market sources available", { cause: e });
  }

  const staleInfo = snapshots.map((s) => market.measureStaleness(s));
  const worstStaleMs = Math.max(0, ...staleInfo.map((s) => s.staleMs));
  const allWithinBudget = staleInfo.every((s) => s.withinBudget);

  if (!allWithinBudget) {
    log?.warn("Oracle staleness exceeded budget", {
      marketConditions: { worstStaleMs, budgetMs: config.maxStalenessMs },
    });
  }

  const gate4Attestation = hashJsonPayload(
    snapshots.map((s) => ({
      asset: s.asset,
      priceUsd: s.priceUsd,
      freshnessAttestation: s.freshnessAttestation,
      staleMs: market.measureStaleness(s).staleMs,
    }))
  );

  return { snapshots, gate4Attestation, worstStaleMs, allWithinBudget };
}

import type { L4Network, MevRoute, RoutingDecision } from "../types/index.js";
import { resolveFlashbotsUrl } from "../registry/network-registry.js";

export interface MevRoutingInput {
  network: L4Network;
  stepIndex: number;
  sandwichRisk: "none" | "low" | "medium" | "high";
  mevToleranceEth: number;
  attackerProfitEth?: number;
}

export function selectMevRoute(input: MevRoutingInput): RoutingDecision {
  const profit = input.attackerProfitEth ?? 0;
  const privateRequired =
    profit > input.mevToleranceEth ||
    input.sandwichRisk === "high" ||
    input.sandwichRisk === "medium";

  let route: MevRoute = "public_rpc";
  let reason = "Low MEV risk — public RPC acceptable";

  if (privateRequired) {
    if (input.network === "ethereum_sepolia" && resolveFlashbotsUrl(input.network)) {
      route = "flashbots_protect";
      reason = "MEV tolerance exceeded — Flashbots Protect";
    } else if (input.network === "arbitrum_sepolia") {
      route = "sequencer_private";
      reason = "MEV tolerance exceeded — Arbitrum sequencer-direct";
    } else if (input.network === "zksync_sepolia") {
      route = "zksync_aa_priority";
      reason = "MEV tolerance exceeded — zkSync AA priority queue";
    } else {
      route = "sequencer_private";
      reason = "MEV tolerance exceeded — private sequencer path";
    }
  }

  return {
    stepIndex: input.stepIndex,
    route,
    reason,
    privateRequired,
  };
}

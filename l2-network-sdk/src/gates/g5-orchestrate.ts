import { hashConcat, hashJsonPayload } from "../crypto/hash.js";
import { getChain, resolveChainKey } from "../registry/chain-registry.js";
import type {
  BridgeRouterType,
  GateResult,
  L2NetworkPlan,
  L2NetworkRequest,
  RoutingDecision,
} from "../types/index.js";
import type { Hex } from "viem";

export function gate5Orchestrate(input: {
  req: L2NetworkRequest;
  resolved: "zksync" | "arbitrum";
  routing: RoutingDecision;
  gateResults: GateResult[];
  gateHashes: Record<string, Hex>;
  dryRun: boolean;
  live?: boolean;
}): { networkPlan: L2NetworkPlan; g5Hash: Hex } {
  const chainKey = resolveChainKey(input.resolved, input.req.chainId);
  const chain = getChain(chainKey);
  const g5Hash = hashConcat([
    input.gateHashes.g0,
    input.gateHashes.g1,
    input.gateHashes.g2,
    input.gateHashes.g3,
    input.gateHashes.g4,
    hashJsonPayload(input.routing),
  ]);

  const bridgeMeta = input.gateResults.find((g) => g.gateId === "L2-NET-GATE-04")?.metadata as
    | Record<string, unknown>
    | undefined;

  const networkPlan: L2NetworkPlan = {
    version: "l2-net-v1",
    targetChain: input.req.targetChain,
    resolvedChain: input.resolved,
    chainId: chain.chainId,
    routing: input.routing,
    ...(bridgeMeta?.router
      ? {
          bridge: {
            router: bridgeMeta.router as BridgeRouterType,
            feeToken: bridgeMeta.feeToken as `0x${string}` | undefined,
            receiverEncoding: bridgeMeta.receiverEncoding as Hex | undefined,
          },
        }
      : {}),
    proofs: { ...input.gateHashes, g5: g5Hash },
    metadata: {
      plannedAt: new Date().toISOString(),
      dryRun: input.dryRun,
      liveMode: input.live ?? false,
      softFinalityMs: chain.softFinalityMs ?? 1000,
    },
  };

  return { networkPlan, g5Hash };
}

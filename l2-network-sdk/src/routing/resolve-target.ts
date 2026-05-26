import { isArbNativeProtocol } from "../registry/chain-registry.js";
import type { L2NetworkRequest } from "../types/index.js";

/** Rule: zkSync primary; Arbitrum fallback for arb-native liquidity protocols. */
export function resolveExecutionTarget(
  req: L2NetworkRequest
): "zksync" | "arbitrum" {
  if (req.targetChain === "zksync") return "zksync";
  if (req.targetChain === "arbitrum") return "arbitrum";
  if (isArbNativeProtocol(req.protocol)) return "arbitrum";
  return "zksync";
}

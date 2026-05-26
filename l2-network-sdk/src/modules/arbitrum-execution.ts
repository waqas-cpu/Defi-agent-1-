import { arbitrumSepolia } from "viem/chains";
import { createPublicClient, fallback, http, type Transport } from "viem";
import type { L2NetworkGateConfig } from "../config/l2-network-config.js";
import { isProductionEnv } from "../config/resolve-config.js";
import { envRpc, getChain, type ChainKey } from "../registry/chain-registry.js";

/** Rule: Direct sequencer first, then public RPC (viem fallback). */
export function createArbitrumTransport(chainKey: ChainKey = "arbitrum_sepolia"): Transport {
  const chain = getChain(chainKey);
  const transports = [];
  const seq = chain.seqEnv ? process.env[chain.seqEnv]?.trim() : undefined;
  const rpc =
    (chain.rpcEnv ? process.env[chain.rpcEnv]?.trim() : undefined) ||
    (chain.fallbackRpcEnv ? process.env[chain.fallbackRpcEnv]?.trim() : undefined);

  if (seq) transports.push(http(seq));
  if (rpc) transports.push(http(rpc));

  if (transports.length === 0) {
    if (isProductionEnv()) {
      throw new Error("ARB_SEQ_URL and ARB_RPC_URL required in production");
    }
    return http("https://sepolia-rollup.arbitrum.io/rpc");
  }
  return transports.length === 1 ? transports[0]! : fallback(transports);
}

export function createArbitrumPublicClient(chainKey: ChainKey = "arbitrum_sepolia") {
  return createPublicClient({
    chain: arbitrumSepolia,
    transport: createArbitrumTransport(chainKey),
  });
}

export interface ArbitrumValidationInput {
  protocol?: string;
  intent: string;
  slaFastLiquidity?: boolean;
  bridgeType?: string;
  dryRun?: boolean;
}

export function validateArbitrumExecution(
  config: L2NetworkGateConfig["gate2"],
  chainKey: ChainKey,
  input: ArbitrumValidationInput
): {
  fallbackTransportOk: boolean;
  withdrawalAllowed: boolean;
  violations: string[];
} {
  const violations: string[] = [];
  const hasSeq = Boolean(getChain(chainKey).seqEnv && process.env.ARB_SEQ_URL?.trim());
  const hasRpc = Boolean(envRpc(chainKey));
  const fallbackTransportOk = hasSeq && hasRpc;

  if (config.requireFallbackTransport && !fallbackTransportOk && !input.dryRun) {
    violations.push(
      "ARB_FALLBACK_TRANSPORT: ARB_SEQ_URL and ARB_RPC_URL required for fallback()"
    );
  }

  let withdrawalAllowed = true;
  if (
    input.intent === "withdraw_l1" &&
    input.slaFastLiquidity &&
    input.bridgeType !== "across"
  ) {
    withdrawalAllowed = false;
    violations.push(
      "ARB_WITHDRAWAL_SLA: native bridge blocked — 7-day fraud window; use Across (fast_liquidity)"
    );
  }

  return {
    fallbackTransportOk: fallbackTransportOk || Boolean(input.dryRun),
    withdrawalAllowed,
    violations,
  };
}

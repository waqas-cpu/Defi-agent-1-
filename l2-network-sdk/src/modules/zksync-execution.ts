import type { Address } from "viem";
import type { L2NetworkGateConfig } from "../config/l2-network-config.js";
import { getChain, type ChainKey } from "../registry/chain-registry.js";

export interface ZkSyncValidationInput {
  requiresGasAbstraction?: boolean;
  paymasterAddress?: Address;
  estimatedGasWei?: bigint;
  dryRun?: boolean;
}

export interface ZkSyncValidationResult {
  paymasterValid: boolean;
  gasWithinThreshold: boolean;
  softFinalityMs: number;
  estimatedFeeUsd: number;
  violations: string[];
}

/** Rule: native AA paymaster params only — no external EIP-4337 bundler. */
export function validateZkSyncExecution(
  config: L2NetworkGateConfig["gate1"],
  chainKey: ChainKey,
  input: ZkSyncValidationInput
): ZkSyncValidationResult {
  const chain = getChain(chainKey);
  const violations: string[] = [];
  const ethUsd = Number(process.env.ETH_USD_PRICE ?? "3000");
  const gasWei = input.estimatedGasWei ?? 150_000n;
  const feeEth = Number(gasWei) / 1e18;
  const estimatedFeeUsd = feeEth * ethUsd;

  let paymasterValid = true;
  if (input.requiresGasAbstraction) {
    const pm =
      input.paymasterAddress ??
      (process.env.PAYMASTER_ADDR?.trim() as Address | undefined);
    if (!pm?.match(/^0x[a-fA-F0-9]{40}$/)) {
      paymasterValid = false;
      violations.push(
        "ZK_AA_PAYMASTER: requires PAYMASTER_ADDR or paymasterAddress (native zkSync AA only)"
      );
    }
  }

  const gasWithinThreshold = estimatedFeeUsd <= config.maxFeeUsd;
  if (!gasWithinThreshold && !input.dryRun) {
    violations.push(
      `ZK_GAS_THRESHOLD: estimated $${estimatedFeeUsd.toFixed(6)} > $${config.maxFeeUsd}`
    );
  }

  return {
    paymasterValid,
    gasWithinThreshold: gasWithinThreshold || Boolean(input.dryRun),
    softFinalityMs: chain.softFinalityMs ?? config.softFinalityMs,
    estimatedFeeUsd,
    violations,
  };
}

/** zkSync paymaster params placeholder — native AA, not external bundler. */
export function getPaymasterParams(paymaster: Address): {
  paymaster: Address;
  paymasterInput: `0x${string}`;
} {
  return {
    paymaster,
    paymasterInput: "0x",
  };
}

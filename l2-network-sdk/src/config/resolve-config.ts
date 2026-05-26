import { defaultL2NetworkConfig, type L2NetworkGateConfig } from "./l2-network-config.js";

export function isProductionEnv(): boolean {
  return (
    process.env.L2_NETWORK_ENV === "production" ||
    process.env.NODE_ENV === "production"
  );
}

export function isLiveMode(): boolean {
  return process.env.L2_NETWORK_LIVE === "true";
}

/**
 * Resolves dry-run vs live planning.
 * Production + L2_NETWORK_LIVE=true → never dry-run (gates enforced fully).
 */
export function resolveDryRun(requestDryRun?: boolean): boolean {
  const live = isLiveMode();
  if (isProductionEnv()) {
    if (live) return false;
    return requestDryRun ?? true;
  }
  if (requestDryRun !== undefined) return requestDryRun;
  return !live;
}

/** When false, gates must not relax violations (production live path). */
export function shouldRelaxGates(dryRun: boolean): boolean {
  return dryRun && !isLiveMode();
}

export function assertProductionLiveConfig(): void {
  if (!isProductionEnv() || !isLiveMode()) return;
  if (process.env.L2_NETWORK_ALLOW_INSECURE === "1") return;
  const missing = [
    "ZKSYNC_RPC_URL",
    "ARB_SEQ_URL",
    "ARB_RPC_URL",
    "PAYMASTER_ADDR",
    "LINK_TOKEN_ADDRESS",
    "ETH_USD_PRICE",
  ].filter((k) => !process.env[k]?.trim());
  if (missing.length) {
    throw new Error(
      `L2_NETWORK_LIVE=true requires: ${missing.join(", ")}. Set L2_NETWORK_ALLOW_INSECURE=1 only for local debugging.`
    );
  }
}

export function resolveL2NetworkConfig(
  partial?: Partial<L2NetworkGateConfig>
): L2NetworkGateConfig {
  const prod = isProductionEnv();
  return {
    ...defaultL2NetworkConfig,
    ...partial,
    gate0: { strictEnv: prod, ...partial?.gate0 },
  };
}

/** @deprecated Use resolveDryRun() */
export function defaultDryRun(): boolean {
  return resolveDryRun();
}

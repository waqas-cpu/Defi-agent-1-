import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { isProductionEnv } from "../config/resolve-config.js";

export type ChainKey =
  | "zksync_sepolia"
  | "zksync_era"
  | "arbitrum_sepolia"
  | "arbitrum_one";

export interface ChainEntry {
  componentId: string;
  chainId: number;
  viemChain: string;
  rpcEnv?: string;
  paymasterEnv?: string;
  seqEnv?: string;
  fallbackRpcEnv?: string;
  maxFeeUsd: number;
  softFinalityMs?: number;
  fraudProofDays?: number;
}

interface RegistryFile {
  version: number;
  chains: Record<ChainKey, ChainEntry>;
  arbNativeProtocols: string[];
  bridgeMatrix: Record<string, BridgeRouterType>;
}

export type BridgeRouterType = "ccip" | "cctp" | "native" | "across";

let cached: RegistryFile | null = null;

export function loadChainRegistry(): RegistryFile {
  if (cached) return cached;
  const dir = dirname(fileURLToPath(import.meta.url));
  const raw = readFileSync(join(dir, "..", "..", "chain-registry.json"), "utf8");
  cached = JSON.parse(raw) as RegistryFile;
  return cached;
}

export function getChain(key: ChainKey): ChainEntry {
  const reg = loadChainRegistry();
  const c = reg.chains[key];
  if (!c) throw new Error(`Unknown chain ${key}`);
  return c;
}

export function resolveChainKey(
  target: "zksync" | "arbitrum",
  chainId?: number
): ChainKey {
  if (chainId === 324) return "zksync_era";
  if (chainId === 42161) return "arbitrum_one";
  if (chainId === 300) return "zksync_sepolia";
  if (chainId === 421614) return "arbitrum_sepolia";
  if (isProductionEnv()) {
    return target === "zksync" ? "zksync_era" : "arbitrum_one";
  }
  return target === "zksync" ? "zksync_sepolia" : "arbitrum_sepolia";
}

export function isArbNativeProtocol(protocol?: string): boolean {
  if (!protocol) return false;
  const p = protocol.toLowerCase();
  return loadChainRegistry().arbNativeProtocols.some(
    (x) => x.toLowerCase() === p
  );
}

export function resolveBridgeForIntent(
  intent: string,
  bridgeType?: BridgeRouterType
): BridgeRouterType {
  if (bridgeType) return bridgeType;
  if (intent === "bridge") return "ccip";
  return "native";
}

export function envRpc(key: ChainKey): string | undefined {
  const c = getChain(key);
  const primary = c.rpcEnv ? process.env[c.rpcEnv]?.trim() : undefined;
  if (primary) return primary;
  if (c.fallbackRpcEnv) return process.env[c.fallbackRpcEnv]?.trim();
  return undefined;
}

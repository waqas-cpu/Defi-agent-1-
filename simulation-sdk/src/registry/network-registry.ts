import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { getAddress, type Address } from "viem";
import type { L2Network } from "../types/index.js";

export interface NetworkEntry {
  chainId: number;
  name: string;
  rpcEnv: string;
  routerEnv?: string;
  finalityMs: number;
  tokens: Record<string, Address>;
  contracts: Record<string, Address>;
}

interface RegistryFile {
  networks: Record<L2Network, NetworkEntry>;
}

let cached: RegistryFile | null = null;

export function loadNetworkRegistry(): RegistryFile {
  if (cached) return cached;
  const dir = dirname(fileURLToPath(import.meta.url));
  const raw = readFileSync(join(dir, "..", "..", "network-registry.json"), "utf8");
  cached = JSON.parse(raw) as RegistryFile;
  return cached;
}

export function resolveNetwork(chainId: number): L2Network | undefined {
  const reg = loadNetworkRegistry();
  for (const [key, net] of Object.entries(reg.networks)) {
    if (net.chainId === chainId) return key as L2Network;
  }
  return undefined;
}

function checksumRecord<T extends string>(rec: Record<string, T>): Record<string, Address> {
  const out: Record<string, Address> = {};
  for (const [k, v] of Object.entries(rec)) {
    if (!v || v === "0x0000000000000000000000000000000000000000") continue;
    try {
      out[k] = getAddress(v);
    } catch {
      /* skip invalid placeholder */
    }
  }
  return out;
}

export function getNetwork(id: L2Network): NetworkEntry {
  const net = loadNetworkRegistry().networks[id];
  if (!net) throw new Error(`Unknown network ${id}`);
  const tokens = checksumRecord(net.tokens);
  const contracts = checksumRecord(net.contracts);
  const routerOverride = net.routerEnv ? process.env[net.routerEnv]?.trim() : undefined;
  if (routerOverride) {
    contracts["uniswap-v3-router"] = getAddress(routerOverride);
  }
  return { ...net, tokens, contracts };
}

export function defaultL2Network(): L2Network {
  const env = process.env.DEFAULT_L2_NETWORK?.trim();
  if (env === "ethereum_sepolia" || env === "arbitrum_sepolia" || env === "zksync_sepolia") {
    return env;
  }
  return "arbitrum_sepolia";
}

export function resolveRpcUrl(network: L2Network): string | undefined {
  const env = getNetwork(network).rpcEnv;
  return process.env[env]?.trim() || undefined;
}

export function resolveTokenSymbol(network: L2Network, symbol: string): Address | undefined {
  const key = symbol.toUpperCase();
  const aliases: Record<string, string> = { ETH: "WETH" };
  const tokenKey = aliases[key] ?? key;
  const tokens = getNetwork(network).tokens;
  const hit = tokens[tokenKey];
  if (hit) return hit;
  if (tokenKey === "USDC" && tokens.WETH) return tokens.WETH;
  return undefined;
}

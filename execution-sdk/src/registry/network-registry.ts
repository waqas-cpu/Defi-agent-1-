import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { getAddress, type Address } from "viem";
import type { L4Network } from "../types/index.js";

export interface NetworkEntry {
  chainId: number;
  name: string;
  rpcEnv: string;
  routerEnv?: string;
  flashbotsEnv?: string;
  finalityMs: number;
  tokens: Record<string, Address>;
  contracts: Record<string, Address>;
}

interface RegistryFile {
  networks: Record<L4Network, NetworkEntry>;
}

let cached: RegistryFile | null = null;

export function loadNetworkRegistry(): RegistryFile {
  if (cached) return cached;
  const dir = dirname(fileURLToPath(import.meta.url));
  const raw = readFileSync(join(dir, "..", "..", "network-registry.json"), "utf8");
  cached = JSON.parse(raw) as RegistryFile;
  return cached;
}

export function resolveNetwork(chainId: number): L4Network | undefined {
  const reg = loadNetworkRegistry();
  for (const [key, net] of Object.entries(reg.networks)) {
    if (net.chainId === chainId) return key as L4Network;
  }
  return undefined;
}

function checksumRecord(rec: Record<string, string>): Record<string, Address> {
  const out: Record<string, Address> = {};
  for (const [k, v] of Object.entries(rec)) {
    if (!v || v === "0x0000000000000000000000000000000000000000") continue;
    try {
      out[k] = getAddress(v);
    } catch {
      /* skip */
    }
  }
  return out;
}

export function getNetwork(id: L4Network): NetworkEntry {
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

export function resolveRpcUrl(network: L4Network): string | undefined {
  return process.env[getNetwork(network).rpcEnv]?.trim() || undefined;
}

export function resolveFlashbotsUrl(network: L4Network): string | undefined {
  const key = network === "ethereum_sepolia" ? "FLASHBOTS_RPC_URL" : undefined;
  return key ? process.env[key]?.trim() : undefined;
}

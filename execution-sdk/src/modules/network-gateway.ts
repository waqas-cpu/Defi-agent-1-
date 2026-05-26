import {
  createPublicClient,
  createWalletClient,
  http,
  type Address,
  type Chain,
  type Hex,
  type PublicClient,
  type WalletClient,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { arbitrumSepolia, sepolia, zksyncSepoliaTestnet } from "viem/chains";
import type { BuiltTransaction, L4Network, MevRoute } from "../types/index.js";
import {
  getNetwork,
  resolveFlashbotsUrl,
  resolveNetwork,
  resolveRpcUrl,
} from "../registry/network-registry.js";

const CHAINS: Record<L4Network, Chain> = {
  ethereum_sepolia: sepolia,
  arbitrum_sepolia: arbitrumSepolia,
  zksync_sepolia: zksyncSepoliaTestnet,
};

export function getChain(network: L4Network): Chain {
  return CHAINS[network];
}

export function resolveTransport(network: L4Network, route: MevRoute): string {
  if (route === "flashbots_protect") {
    const fb = resolveFlashbotsUrl(network);
    if (fb) return fb;
  }
  const rpc = resolveRpcUrl(network);
  if (!rpc) throw new Error(`RPC missing for ${network}`);
  return rpc;
}

export function createExecutionClients(
  network: L4Network,
  route: MevRoute,
  privateKey: Hex
): { public: PublicClient; wallet: WalletClient } {
  const chain = getChain(network);
  const transport = http(resolveTransport(network, route), { timeout: 30_000 });
  const account = privateKeyToAccount(privateKey);
  return {
    public: createPublicClient({ chain, transport }),
    wallet: createWalletClient({ chain, transport, account }),
  };
}

export function getSignerAddress(privateKey: Hex): Address {
  return privateKeyToAccount(privateKey).address;
}

export async function broadcastTransaction(
  wallet: WalletClient,
  built: BuiltTransaction,
  nonce: number,
  dryRun: boolean
): Promise<{ txHash: Hex; status: "dry_run" | "submitted" }> {
  if (dryRun) {
    const hash = `0x${"dry".repeat(16)}${String(nonce).padStart(8, "0")}` as Hex;
    return { txHash: hash, status: "dry_run" };
  }

  const network = resolveNetwork(built.chainId);
  if (!network) throw new Error(`Unsupported chainId ${built.chainId}`);
  const hash = await wallet.sendTransaction({
    account: wallet.account!,
    chain: getChain(network),
    to: built.to,
    data: built.data,
    value: built.value,
    gas: built.gas,
    nonce,
  });
  return { txHash: hash, status: "submitted" };
}

import { createPublicClient, http, keccak256, stringToHex, type Address, type Hex, type PublicClient } from "viem";
import { arbitrumSepolia, sepolia, zksyncSepoliaTestnet } from "viem/chains";
import type { Layer2GateConfig } from "../config/layer2-config.js";
import type { ForkContext, L2Network, SimulationMode } from "../types/index.js";
import {
  defaultL2Network,
  getNetwork,
  resolveNetwork,
  resolveRpcUrl,
} from "../registry/network-registry.js";
import { Layer2GateError } from "../errors/gate-errors.js";

const CHAINS = {
  ethereum_sepolia: sepolia,
  arbitrum_sepolia: arbitrumSepolia,
  zksync_sepolia: zksyncSepoliaTestnet,
} as const;

export interface G1ForkInput {
  chainId: number;
  network?: L2Network;
  account?: Address;
  forkBlockNumber?: bigint;
  forceMode?: SimulationMode;
}

export interface G1ForkOutput {
  context: ForkContext;
  client: PublicClient | null;
  gate1Hash: Hex;
  rpcLatencyMs: number;
}

const DEFAULT_ACCOUNT = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266" as Address;

export function hashForkContext(ctx: ForkContext): Hex {
  return keccak256(
    stringToHex(
      JSON.stringify({
        mode: ctx.mode,
        network: ctx.network,
        chainId: ctx.chainId,
        block: ctx.forkBlockNumber?.toString(),
        account: ctx.account,
      })
    )
  );
}

export class ForkStateManager {
  constructor(private readonly config: Layer2GateConfig["gate1"]) {}

  async setup(input: G1ForkInput): Promise<G1ForkOutput> {
    const network =
      input.network ??
      resolveNetwork(input.chainId) ??
      (process.env.DEFAULT_L2_NETWORK as L2Network | undefined) ??
      defaultL2Network() ??
      this.config.defaultNetwork;
    const net = getNetwork(network);
    const rpcUrl = process.env.ANVIL_RPC_URL?.trim() || resolveRpcUrl(network);

    let mode: SimulationMode =
      input.forceMode ?? (rpcUrl ? "rpc_call" : "deterministic");
    let client: PublicClient | null = null;
    let forkBlockNumber = input.forkBlockNumber;
    let rpcLatencyMs = 0;

    if (rpcUrl && mode !== "deterministic") {
      const t0 = Date.now();
      try {
        const pub = createPublicClient({
          chain: CHAINS[network],
          transport: http(rpcUrl, { timeout: this.config.rpcTimeoutMs }),
        });
        client = pub as PublicClient;
        if (!forkBlockNumber) {
          forkBlockNumber = await pub.getBlockNumber();
        }
        rpcLatencyMs = Date.now() - t0;
        mode = process.env.ANVIL_RPC_URL ? "fork" : "rpc_call";
      } catch (e) {
        if (input.forceMode && input.forceMode !== "deterministic") {
          throw new Layer2GateError("G1", "G1-RPC", `RPC failed: ${e}`, { cause: e });
        }
        mode = "deterministic";
        client = null;
        rpcLatencyMs = -1;
      }
    }

    const context: ForkContext = {
      mode,
      network,
      chainId: net.chainId,
      rpcUrl: rpcUrl ?? "deterministic://local",
      account: input.account ?? DEFAULT_ACCOUNT,
      ...(forkBlockNumber !== undefined ? { forkBlockNumber } : {}),
    };

    return {
      context,
      client,
      gate1Hash: hashForkContext(context),
      rpcLatencyMs,
    };
  }
}

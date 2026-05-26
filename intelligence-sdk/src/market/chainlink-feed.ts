import { createPublicClient, http, parseAbi } from "viem";
import { mainnet } from "viem/chains";

const AGGREGATOR_V3_ABI = parseAbi([
  "function latestRoundData() view returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)",
  "function decimals() view returns (uint8)",
]);

export interface ChainlinkPriceReader {
  readPriceUsd(): Promise<{ priceUsd: number; updatedAtMs: number }>;
}

export function createChainlinkEthUsdReader(
  rpcUrl: string,
  feedAddress: `0x${string}`
): ChainlinkPriceReader {
  const client = createPublicClient({
    chain: mainnet,
    transport: http(rpcUrl, { timeout: 8_000 }),
  });

  return {
    async readPriceUsd() {
      const [round, decimals] = await Promise.all([
        client.readContract({
          address: feedAddress,
          abi: AGGREGATOR_V3_ABI,
          functionName: "latestRoundData",
        }),
        client.readContract({
          address: feedAddress,
          abi: AGGREGATOR_V3_ABI,
          functionName: "decimals",
        }),
      ]);
      const answer = round[1];
      const updatedAt = round[3];
      const priceUsd = Number(answer) / 10 ** Number(decimals);
      return { priceUsd, updatedAtMs: Number(updatedAt) * 1000 };
    },
  };
}

export function chainlinkFromEnv(): ChainlinkPriceReader | undefined {
  const rpc = process.env.MAINNET_RPC_URL;
  const feed = process.env.CHAINLINK_ETH_USD_FEED as `0x${string}` | undefined;
  if (!rpc || !feed) return undefined;
  return createChainlinkEthUsdReader(rpc, feed);
}

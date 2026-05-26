import { encodeFunctionData, getAddress, parseUnits, type Address, type Hex } from "viem";
import { SWAP_ROUTER_ABI } from "../abi/uniswap-v3.js";
import type { ForkContext, SimulationStep } from "../types/index.js";
import { getNetwork, resolveTokenSymbol } from "../registry/network-registry.js";
import { Layer2GateError } from "../errors/gate-errors.js";

export interface EncodedTx {
  to: Address;
  data: Hex;
  value: bigint;
}

export function encodeSimulationStep(ctx: ForkContext, step: SimulationStep, stepIndex: number): EncodedTx {
  if (step.type === "swap" && step.protocol === "uniswap-v3") {
    const net = getNetwork(ctx.network);
    const router = net.contracts["uniswap-v3-router"];
    if (!router) {
      throw new Layer2GateError("G2", "G2-ENCODE", `No router for ${ctx.network}`);
    }
    if (ctx.mode === "deterministic") {
      return {
        to: getAddress(router),
        data: `0x${"00".repeat(68)}` as Hex,
        value: 0n,
      };
    }
    const tokenIn = resolveTokenSymbol(ctx.network, step.from ?? "ETH");
    const tokenOut = resolveTokenSymbol(ctx.network, step.to ?? "USDC");
    if (!tokenIn || !tokenOut) {
      throw new Layer2GateError("G2", "G2-ENCODE", `Unknown token pair ${step.from}/${step.to}`);
    }
    const amountIn = parseUnits(String(step.amount ?? 1), 18);
    const slippage = step.slippage ?? 0.005;
    const minOut =
      step.estimatedOutput != null
        ? BigInt(Math.floor(step.estimatedOutput * (1 - slippage) * 1e6))
        : 0n;

    const data = encodeFunctionData({
      abi: SWAP_ROUTER_ABI,
      functionName: "exactInputSingle",
      args: [
        {
          tokenIn: getAddress(tokenIn),
          tokenOut: getAddress(tokenOut),
          fee: 500,
          recipient: getAddress(ctx.account),
          amountIn,
          amountOutMinimum: minOut,
          sqrtPriceLimitX96: 0n,
        },
      ],
    });

    const weth = resolveTokenSymbol(ctx.network, "ETH");
    const sendEthValue =
      ctx.mode === "fork" &&
      weth &&
      getAddress(tokenIn) === getAddress(weth);
    return {
      to: getAddress(router),
      data,
      value: sendEthValue ? amountIn : 0n,
    };
  }

  if (step.type === "custom" && step.metadata?.calldata && step.metadata?.to) {
    return {
      to: step.metadata.to as Address,
      data: step.metadata.calldata as Hex,
      value: BigInt(String(step.metadata.value ?? 0)),
    };
  }

  throw new Layer2GateError("G2", "G2-ENCODE", `Unsupported step type ${step.type} at index ${stepIndex}`);
}
